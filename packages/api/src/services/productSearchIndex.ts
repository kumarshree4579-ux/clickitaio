import { Product } from '../models/product';
import { buildProductSearchIndex } from '../utils/productSearch';

const BATCH_SIZE = 100;
const BATCH_DELAY_MS = 100;
const MIGRATION_ID = 'product-search-index-v1';

const delay = (milliseconds: number) => new Promise(resolve => setTimeout(resolve, milliseconds));

export async function ensureProductSearchIndex(): Promise<void> {
  const migrationRecords = Product.db.collection('app_migrations');
  await migrationRecords.createIndex({ migrationKey: 1 }, { unique: true });
  const migrationRecord = await migrationRecords.findOne({ migrationKey: MIGRATION_ID });
  if (migrationRecord?.completedAt) {
    await Product.collection.createIndex({ status: 1, searchSignatures: 1 });
    return;
  }

  const cursor = Product.find({
    $or: [
      { searchTokens: { $exists: false } },
      { searchSignatures: { $exists: false } },
    ],
  })
    .select('name tags')
    .lean()
    .cursor({ batchSize: BATCH_SIZE });

  let updated = 0;
  let operations: {
    updateOne: {
      filter: { _id: unknown; $or: Record<string, unknown>[] };
      update: { $set: ReturnType<typeof buildProductSearchIndex> };
    };
  }[] = [];

  const flush = async () => {
    if (!operations.length) return;
    const result = await Product.bulkWrite(operations, { ordered: false });
    updated += result.modifiedCount;
    operations = [];
    await delay(BATCH_DELAY_MS);
  };

  for await (const product of cursor) {
    operations.push({
      updateOne: {
        filter: {
          _id: product._id,
          $or: [
            { searchTokens: { $exists: false } },
            { searchSignatures: { $exists: false } },
          ],
        },
        update: { $set: buildProductSearchIndex(product) },
      },
    });
    if (operations.length >= BATCH_SIZE) await flush();
  }
  await flush();

  await Product.collection.createIndex({ status: 1, searchSignatures: 1 });
  await migrationRecords.updateOne(
    { migrationKey: MIGRATION_ID },
    { $set: { completedAt: new Date(), updatedProducts: updated } },
    { upsert: true }
  );
  console.log(`Product search index ready; backfilled ${updated} existing products.`);
}

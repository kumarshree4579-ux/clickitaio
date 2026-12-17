import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { Product } from './models/product';
import { buildProductSearchIndex } from './utils/productSearch';

dotenv.config();

async function migrateProductSearchIndex() {
  if (!process.env.MONGO_URI) {
    throw new Error('Missing required env var: MONGO_URI');
  }

  await mongoose.connect(process.env.MONGO_URI);
  let updated = 0;

  try {
    await Product.createIndexes();
    const cursor = Product.find({}, 'name tags').cursor();
    for await (const product of cursor) {
      await Product.updateOne(
        { _id: product._id },
        { $set: buildProductSearchIndex(product) }
      );
      updated++;
      if (updated % 500 === 0) {
        console.log(`Indexed ${updated} products...`);
      }
    }
    console.log(`Product search index backfill complete: ${updated} products updated.`);
  } finally {
    await mongoose.disconnect();
  }
}

migrateProductSearchIndex().catch(error => {
  console.error('Product search index migration failed:', error);
  process.exitCode = 1;
});

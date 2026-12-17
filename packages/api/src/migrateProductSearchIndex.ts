import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { ensureProductSearchIndex } from './services/productSearchIndex';

dotenv.config();

async function migrateProductSearchIndex() {
  if (!process.env.MONGO_URI) {
    throw new Error('Missing required env var: MONGO_URI');
  }

  await mongoose.connect(process.env.MONGO_URI);
  try {
    await ensureProductSearchIndex();
  } finally {
    await mongoose.disconnect();
  }
}

migrateProductSearchIndex().catch(error => {
  console.error('Product search index migration failed:', error);
  process.exitCode = 1;
});

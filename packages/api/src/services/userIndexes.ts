import { User } from '../models/user';

async function replaceIndex(field: 'email' | 'mobile'): Promise<void> {
  const collection = User.db.collection('users');
  await collection.updateMany(
    { [field]: null },
    { $unset: { [field]: '' } },
  );

  try {
    await collection.dropIndex(`${field}_1`);
  } catch (error) {
    if (!(typeof error === 'object' && error !== null && 'code' in error && error.code === 27)) {
      throw error;
    }
  }

  await collection.createIndex(
    { [field]: 1 },
    {
      unique: true,
      partialFilterExpression: { [field]: { $type: 'string' } },
      name: `${field}_1`,
    },
  );
}

export async function ensureUserIndexes(): Promise<void> {
  await replaceIndex('email');
  await replaceIndex('mobile');
}

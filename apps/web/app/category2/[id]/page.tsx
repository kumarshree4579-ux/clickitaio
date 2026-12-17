import Link from 'next/link';
import { notFound } from 'next/navigation';
import API from '../../../lib/api';
import InfiniteProducts from '../../categories/[id]/InfiniteProducts';

interface Category {
  _id: string;
  name: string;
  parent?: string | { _id: string } | null;
}

function getParentId(category: Category): string | null {
  return typeof category.parent === 'string' ? category.parent : category.parent?._id || null;
}

async function getCategories(): Promise<Category[]> {
  try {
    const response = await fetch(`${API}/categories`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return [];
    const categories: unknown = await response.json();
    return Array.isArray(categories) ? categories as Category[] : [];
  } catch {
    return [];
  }
}

export default async function Category2ProductsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const categories = await getCategories();
  const category = categories.find(item => item._id === id && !getParentId(item));

  if (!category) notFound();

  return (
    <main className="min-h-screen flex-1 bg-gray-50 px-3 py-4 pb-24 sm:px-6 sm:py-6">
      <div className="mx-auto max-w-7xl">
        <nav className="mb-4 flex items-center gap-2 text-xs text-gray-500">
          <Link href="/category2" className="hover:text-primary">Category2</Link>
          <span aria-hidden="true">/</span>
          <span className="font-medium text-gray-800">{category.name}</span>
        </nav>
        <h1 className="mb-4 text-lg font-bold text-gray-900 sm:text-2xl">{category.name}</h1>
        <InfiniteProducts categoryId={category._id} subCategoryId={null} />
      </div>
    </main>
  );
}

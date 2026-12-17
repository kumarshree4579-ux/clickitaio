import Link from 'next/link';
import API from '../../lib/api';
import ReloadButton from '../../components/ReloadButton';

interface Category {
  _id: string;
  name: string;
  parent?: string | { _id: string } | null;
  image?: string | null;
}

function getParentId(category: Category): string | null {
  return typeof category.parent === 'string' ? category.parent : category.parent?._id || null;
}

async function getCategories(): Promise<Category[]> {
  try {
    const response = await fetch(`${API}/categories`, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return [];
    const categories: unknown = await response.json();
    return Array.isArray(categories) ? categories as Category[] : [];
  } catch {
    return [];
  }
}

export default async function Category2Page() {
  const categories = await getCategories();
  const mainCategories = categories.filter(category => !getParentId(category));

  if (!mainCategories.length) {
    return (
      <main className="mx-auto w-full max-w-4xl px-4 py-10 text-center">
        <ReloadButton message="Categories are temporarily unavailable. Please try again." label="Try again" />
      </main>
    );
  }

  return (
    <main className="min-h-screen flex-1 bg-gray-50 px-4 py-5 pb-24 sm:px-6 sm:py-8">
      <div className="mx-auto max-w-5xl">
        <h1 className="text-xl font-bold text-gray-900 sm:text-2xl">Category2</h1>
        <p className="mt-1 text-sm text-gray-500">Browse main categories</p>

        <div className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-4 sm:gap-4 md:grid-cols-5">
          {mainCategories.map(category => (
            <Link
              key={category._id}
              href={`/category2/${category._id}`}
              className="flex min-h-28 flex-col items-center justify-center gap-2 rounded-2xl border border-gray-100 bg-white p-3 text-center shadow-sm transition hover:border-green-200 hover:shadow-md"
            >
              <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-full bg-primary-light">
                {category.image ? (
                  <img src={category.image} alt="" className="h-full w-full object-cover" />
                ) : (
                  <svg className="h-7 w-7 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 6.5 12 3l8 3.5v11L12 21l-8-3.5v-11ZM4 6.5 12 10l8-3.5M12 10v11" />
                  </svg>
                )}
              </div>
              <span className="line-clamp-2 text-xs font-semibold leading-tight text-gray-800 sm:text-sm">
                {category.name}
              </span>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}

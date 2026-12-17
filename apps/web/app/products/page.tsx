import ProductCard from '../../components/ProductCard';
import ProductsClient from './ProductsClient';
import Link from 'next/link';
import RelatedProducts from '../../components/RelatedProducts';

import API from '../../lib/api';

async function getData(sp: any) {
  const params = new URLSearchParams({ limit: '20', status: 'active', page: sp.page || '1' });
  const selectedProductId = typeof sp.selected === 'string' && /^[a-f\d]{24}$/i.test(sp.selected)
    ? sp.selected
    : null;
  if (sp.q) params.set('q', sp.q);
  if (sp.searchEventId) params.set('searchEventId', sp.searchEventId);
  if (sp.category) params.set('category', sp.category);
  if (sp.brand) params.set('brand', sp.brand);
  if (sp.newArrival) params.set('newArrival', sp.newArrival);
  if (sp.bestSeller) params.set('bestSeller', sp.bestSeller);
  if (sp.featured) params.set('featured', sp.featured);
  if (sp.sort === 'price_asc') params.set('sort', 'price_asc');
  if (sp.sort === 'price_desc') params.set('sort', 'price_desc');
  if (sp.sort === 'newest') params.set('sort', 'newest');
  try {
    const [prodRes, catsRes, brandsRes, selectedRes] = await Promise.all([
      fetch(`${API}/products?${params}`, { cache: 'no-store' }),
      fetch(`${API}/categories`, { cache: 'no-store' }),
      fetch(`${API}/brands`, { cache: 'no-store' }),
      selectedProductId
        ? fetch(`${API}/products/${selectedProductId}`, { cache: 'no-store' })
        : Promise.resolve(null),
    ]);
    const [data, categories, brands] = await Promise.all([prodRes.json(), catsRes.json(), brandsRes.json()]);
    const selectedProduct = selectedRes?.ok ? await selectedRes.json() : null;
    return {
      products: data.items || [],
      total: data.total || 0,
      suggestion: data.suggestion || null,
      categories,
      brands,
      selectedProduct: selectedProduct?.status === 'active' ? selectedProduct : null,
    };
  } catch {
    return { products: [], total: 0, suggestion: null, categories: [], brands: [], selectedProduct: null };
  }
}

import ReloadButton from '../../components/ReloadButton';

export default async function ProductsPage({ searchParams }: { searchParams: Promise<any> }) {
  const sp = await searchParams;
  const { products, total, suggestion, categories, brands, selectedProduct } = await getData(sp);
  const page = parseInt(sp.page || '1');
  const topCats = (categories as any[]).filter(c => !c.parent);

  const activeFilters = [
    sp.category && { label: topCats.find((c: any) => c._id === sp.category)?.name || 'Category', key: 'category' },
    sp.brand && { label: (brands as any[]).find((b: any) => b._id === sp.brand)?.name || 'Brand', key: 'brand' },
    sp.newArrival && { label: 'New Arrivals', key: 'newArrival' },
    sp.bestSeller && { label: 'Best Sellers', key: 'bestSeller' },
    sp.featured && { label: 'Featured', key: 'featured' },
  ].filter(Boolean) as { label: string; key: string }[];

  // Sort products client-side based on sp.sort
  let sorted = [...products];
  if (sp.sort === 'price_asc') sorted.sort((a: any, b: any) => a.sellingPrice - b.sellingPrice);
  else if (sp.sort === 'price_desc') sorted.sort((a: any, b: any) => b.sellingPrice - a.sellingPrice);
  if (selectedProduct) {
    sorted = [selectedProduct, ...sorted.filter((product: any) => product._id !== selectedProduct._id)];
  }
  const selectedIsInResults = selectedProduct && products.some((product: any) => product._id === selectedProduct._id);
  const displayedTotal = total + (selectedProduct && !selectedIsInResults ? 1 : 0);

  return (
    <>
      <main className="w-full px-3 sm:px-6 lg:px-8 py-3 pb-[calc(4rem+env(safe-area-inset-bottom))] sm:py-6 sm:pb-6">

        {/* Breadcrumb */}
        <nav className="flex items-center gap-1.5 text-[11px] sm:text-xs text-gray-400 mb-3 sm:mb-4 overflow-x-auto scrollbar-hide whitespace-nowrap">
          <Link href="/" className="hover:text-primary shrink-0">Home</Link>
          <span>/</span>
          <span className="text-gray-700 font-medium shrink-0">Products</span>
          {sp.q && <><span>/</span><span className="text-gray-700 shrink-0">"{sp.q}"</span></>}
        </nav>

        {/* Pass everything to client for mobile filter drawer + sort */}
        <ProductsClient
          sp={sp}
          topCats={topCats}
          brands={brands as any[]}
          total={displayedTotal}
          page={page}
          activeFilters={activeFilters}
        >
          {/* Product grid — server rendered */}
          {suggestion && sorted.length === 0 && (
            <div className="mb-4 rounded-2xl border border-primary/20 bg-primary-light px-4 py-3 text-sm text-gray-700">
              No exact matches. Did you mean{' '}
              <Link href={`/products?q=${encodeURIComponent(suggestion)}`} className="font-semibold text-primary-dark underline">
                {suggestion}
              </Link>
              ?
            </div>
          )}
          {sorted.length > 0 ? (
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2 sm:gap-4">
              {sorted.map((p: any) => <ProductCard key={p._id} product={p} />)}
            </div>
          ) : (
            activeFilters.length > 0 || sp.q ? (
              <div className="flex flex-col items-center justify-center py-20 bg-white rounded-2xl border border-gray-100">
                <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mb-4">
                  <svg className="w-8 h-8 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </div>
                <p className="text-gray-500 font-medium">We couldn't find products matching these filters.</p>
                <Link href="/products" className="text-primary text-sm hover:underline mt-2">Clear all filters</Link>
              </div>
            ) : (
              <ReloadButton message="Products are temporarily unavailable. Please try again." label="Try again" />
            )
          )}

        </ProductsClient>
        {selectedProduct?.category?._id && selectedProduct.category.name && (
          <RelatedProducts
            categoryId={selectedProduct.category._id}
            categoryName={selectedProduct.category.name}
            excludeId={selectedProduct._id}
          />
        )}
      </main>
    </>
  );
}

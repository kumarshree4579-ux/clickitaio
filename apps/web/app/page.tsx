import Link from 'next/link';
import ProductCard from '../components/ProductCard';
import HeroBanner from '../components/HeroBanner';
import RecentlyViewed from '../components/RecentlyViewed';
import CategorySection from '../components/CategorySection';
import InfiniteHomeCategories from '../components/InfiniteHomeCategories';

import API from '../lib/api';

async function getData() {
  try {
    const signal = AbortSignal.timeout(10000);
    const [featuredRes, newRes, bestRes, catsRes] = await Promise.all([
      fetch(`${API}/products?limit=8&status=active&featured=true`, { next: { revalidate: 60 }, signal }),
      fetch(`${API}/products?limit=8&status=active&newArrival=true`, { next: { revalidate: 60 }, signal }),
      fetch(`${API}/products?limit=4&status=active&bestSeller=true`, { next: { revalidate: 60 }, signal }),
      fetch(`${API}/categories?limit=3&page=1&parent=null`, { next: { revalidate: 60 }, signal }),
    ]);
    const [featured, newArrivals, bestSellers, categories] = await Promise.all([
      featuredRes.json(), newRes.json(), bestRes.json(), catsRes.json(),
    ]);
    let featuredItems = featured.items || [];
    if (!featuredItems.length) {
      const fallback = await fetch(`${API}/products?limit=8&status=active`, { next: { revalidate: 60 }, signal }).then(r => r.json());
      featuredItems = fallback.items || [];
    }

    // Batch-fetch review stats for all products in one request
    const allProducts = [...featuredItems, ...(newArrivals.items || []), ...(bestSellers.items || [])];
    const uniqueIds = [...new Set(allProducts.map((p: any) => p._id))].join(',');
    let ratingMap: Record<string, { avg: number; count: number }> = {};
    if (uniqueIds) {
      try {
        const statsRes = await fetch(`${API}/reviews/stats?productIds=${uniqueIds}`, { next: { revalidate: 60 }, signal });
        if (statsRes.ok) {
          const stats: { productId: string; avg: number; count: number }[] = await statsRes.json();
          for (const s of stats) ratingMap[s.productId] = { avg: s.avg, count: s.count };
        }
      } catch {}
    }

    function withRatings(items: any[]) {
      return items.map((p: any) => ({
        ...p,
        rating: ratingMap[p._id]?.avg,
        reviewsCount: ratingMap[p._id]?.count,
      }));
    }

    return {
      featured: withRatings(featuredItems),
      newArrivals: withRatings(newArrivals.items || []),
      bestSellers: withRatings(bestSellers.items || []),
      categories: (categories || []),
    };
  } catch {
    return { featured: [], newArrivals: [], bestSellers: [], categories: [], failed: true };
  }
}

import ReloadButton from '../components/ReloadButton';

export default async function HomePage() {
  const { featured, newArrivals, bestSellers, categories, failed } = await getData();

  return (
    <div className="min-h-screen flex flex-col">
      <main className="flex-1 pb-6 sm:pb-0">

        {/* Hero Slider — managed from admin banners */}
        <section>
          <HeroBanner />
        </section>

        <section aria-label="Why shop with Clickit" className="max-w-7xl mx-auto w-full px-3 sm:px-6 pt-4 sm:pt-6">
          <div className="grid grid-cols-2 gap-3 sm:gap-5">
            <img src="/clickit-benefit-shopping.webp" alt="Shop for all your daily essentials" className="w-full max-h-72 sm:max-h-96 rounded-2xl bg-[#efffe6] object-contain" />
            <img src="/clickit-benefit-quality.webp" alt="Quality you can trust" className="w-full max-h-72 sm:max-h-96 rounded-2xl bg-[#efffe6] object-contain" />
          </div>
        </section>

        <div className="w-full mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-8 sm:space-y-14 max-w-7xl">

          {/* Categories */}
          {categories.length > 0 && (
            <section>
              <div className="flex items-center justify-between mb-4 sm:mb-6">
                <div>
                  <h2 className="text-lg sm:text-2xl font-bold text-slate-900">Shop by Category</h2>
                  <p className="text-slate-500 text-xs sm:text-sm mt-0.5 sm:mt-1">Browse our wide selection of categories</p>
                </div>
                <Link href="/products" className="text-xs sm:text-sm text-green-700 hover:text-green-800 font-medium flex items-center gap-1 shrink-0">
                  View all <svg className="w-3.5 h-3.5 sm:w-4 sm:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                </Link>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 sm:gap-3">
                {categories.map((c: any) => (
                  <Link key={c._id} href={`/products?category=${c._id}`}
                    className="group flex flex-col items-center gap-1.5 sm:gap-2 p-2 sm:p-3 bg-white rounded-2xl border border-slate-100 hover:border-green-200 hover:shadow-md transition-all">
                    <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl overflow-hidden bg-slate-100 flex items-center justify-center">
                      {c.image ? (
                        <img src={c.image} alt={c.name} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-200" />
                      ) : (
                        <svg className="w-6 h-6 sm:w-7 sm:h-7 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" /></svg>
                      )}
                    </div>
                    <p className="text-[10px] sm:text-xs font-medium text-slate-700 text-center leading-tight">{c.name}</p>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Recently Viewed — personalised, from localStorage */}
          <RecentlyViewed />

          {/* Best Sellers */}
          {bestSellers.length > 0 && (
            <section>
              <div className="flex items-center justify-between mb-4 sm:mb-6">
                <div>
                  <h2 className="text-lg sm:text-2xl font-bold text-slate-900">Best Sellers</h2>
                  <p className="text-slate-500 text-xs sm:text-sm mt-0.5 sm:mt-1">Our most popular products</p>
                </div>
                <Link href="/products?bestSeller=true" className="text-xs sm:text-sm text-green-700 hover:text-green-800 font-medium flex items-center gap-1 shrink-0">
                  View all <svg className="w-3.5 h-3.5 sm:w-4 sm:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                </Link>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-4">
                {bestSellers.map((p: any) => <ProductCard key={p._id} product={p} />)}
              </div>
            </section>
          )}

          {/* Featured Products */}
          {featured.length > 0 && (
            <section>
              <div className="flex items-center justify-between mb-4 sm:mb-6">
                <div>
                  <h2 className="text-lg sm:text-2xl font-bold text-slate-900">Featured Products</h2>
                  <p className="text-slate-500 text-xs sm:text-sm mt-0.5 sm:mt-1">Handpicked just for you</p>
                </div>
                <Link href="/products" className="text-xs sm:text-sm text-green-700 hover:text-green-800 font-medium flex items-center gap-1 shrink-0">
                  View all <svg className="w-3.5 h-3.5 sm:w-4 sm:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                </Link>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
                {featured.map((p: any) => <ProductCard key={p._id} product={p} />)}
              </div>
            </section>
          )}

          {/* New Arrivals */}
          {newArrivals.length > 0 && (
            <section>
              <div className="flex items-center justify-between mb-4 sm:mb-6">
                <div>
                  <h2 className="text-lg sm:text-2xl font-bold text-slate-900">New Arrivals</h2>
                  <p className="text-slate-500 text-xs sm:text-sm mt-0.5 sm:mt-1">Fresh products just added</p>
                </div>
                <Link href="/products?newArrival=true" className="text-xs sm:text-sm text-green-700 hover:text-green-800 font-medium flex items-center gap-1 shrink-0">
                  View all <svg className="w-3.5 h-3.5 sm:w-4 sm:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                </Link>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
                {newArrivals.map((p: any) => <ProductCard key={p._id} product={p} />)}
              </div>
            </section>
          )}

          {failed ? (
            <div className="py-24">
              <ReloadButton message="Failed to load products" label="Try again" />
            </div>
          ) : featured.length === 0 && newArrivals.length === 0 && (
            <div className="text-center py-24">
              <div className="w-20 h-20 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <svg className="w-10 h-10 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" /></svg>
              </div>
              <h3 className="text-xl font-semibold text-slate-700 mb-2">No products yet</h3>
              <p className="text-slate-500">Check back soon for amazing products!</p>
            </div>
          )}

          {/* Infinite Category Blocks */}
          {categories.length > 0 && (
            <InfiniteHomeCategories initialCategories={categories} />
          )}

        </div>
      </main>
    </div>
  );
}

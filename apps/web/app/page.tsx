import { randomInt } from 'node:crypto';
import Link from 'next/link';
import ProductCard from '../components/ProductCard';
import HeroBanner from '../components/HeroBanner';
import RecentlyViewed from '../components/RecentlyViewed';
import InfiniteHomeCategories from '../components/InfiniteHomeCategories';
import API from '../lib/api';
import ReloadButton from '../components/ReloadButton';

async function getData() {
  try {
    const signal = AbortSignal.timeout(10000);
    const [featuredRes, newRes, bestRes, catsRes] = await Promise.all([
      fetch(`${API}/products?limit=8&status=active&featured=true`, { next: { revalidate: 60 }, signal }),
      fetch(`${API}/products?limit=8&status=active&newArrival=true`, { next: { revalidate: 60 }, signal }),
      fetch(`${API}/products?limit=4&status=active&bestSeller=true`, { next: { revalidate: 60 }, signal }),
      fetch(`${API}/categories?limit=6&page=1&parent=null`, { next: { revalidate: 60 }, signal }),
    ]);
    const [featured, newArrivals, bestSellers, categories] = await Promise.all([
      featuredRes.json(), newRes.json(), bestRes.json(), catsRes.json(),
    ]);
    let featuredItems = featured.items || [];
    if (!featuredItems.length) {
      const fallback = await fetch(`${API}/products?limit=8&status=active`, { next: { revalidate: 60 }, signal }).then(r => r.json());
      featuredItems = fallback.items || [];
    }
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
      return items.map((p: any) => ({ ...p, rating: ratingMap[p._id]?.avg, reviewsCount: ratingMap[p._id]?.count }));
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

function SectionHeader({ title, subtitle, href, linkLabel = 'View all' }: { title: string; subtitle?: string; href: string; linkLabel?: string }) {
  return (
    <div className="flex items-end justify-between mb-5 sm:mb-7">
      <div>
        <h2 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight">{title}</h2>
        {subtitle && <p className="text-gray-400 text-sm mt-1">{subtitle}</p>}
      </div>
      <Link href={href} className="hidden sm:flex items-center gap-1.5 text-sm font-semibold text-primary hover:text-primary-dark transition-colors shrink-0">
        {linkLabel}
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
      </Link>
      <Link href={href} className="sm:hidden text-xs font-semibold text-primary shrink-0">
        {linkLabel} →
      </Link>
    </div>
  );
}

export default async function HomePage() {
  const { featured, newArrivals, bestSellers, categories, failed } = await getData();
  const promoSeed = randomInt(1, 2147483647);

  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      <a
        href="https://wa.me/message/WZCDJJSG3FH2M1"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat with Clickit Help & Support on WhatsApp"
        title="Clickit Help & Support"
        className="fixed bottom-[calc(74px+env(safe-area-inset-bottom))] right-4 z-[70] flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-[0_8px_24px_rgba(37,211,102,0.35)] ring-4 ring-white/80 transition-transform hover:scale-105 active:scale-95 sm:bottom-6 sm:right-6"
      >
        <svg
          viewBox="0 0 32 32"
          className="h-8 w-8"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M16.04 3C8.85 3 3 8.84 3 16.01c0 2.29.6 4.53 1.74 6.5L3 29l6.65-1.74a13 13 0 0 0 6.39 1.65h.01C23.24 28.91 29 23.06 29 15.9 29 8.84 23.24 3 16.04 3Zm7.58 18.2c-.32.9-1.88 1.72-2.58 1.83-.66.1-1.5.14-2.42-.15-.56-.17-1.28-.42-2.2-.82-3.87-1.67-6.39-5.58-6.58-5.84-.19-.26-1.57-2.09-1.57-3.98 0-1.89.99-2.82 1.34-3.21.35-.38.77-.48 1.03-.48.26 0 .51.01.74.03.24.01.56-.09.88.67.32.77 1.09 2.66 1.18 2.85.1.19.16.42.03.67-.12.26-.19.42-.38.64-.19.22-.4.49-.57.66-.19.19-.39.39-.17.77.22.38.98 1.62 2.11 2.62 1.45 1.29 2.67 1.69 3.05 1.88.38.19.61.16.83-.1.22-.26.96-1.12 1.22-1.5.26-.38.51-.32.87-.19.35.13 2.24 1.06 2.62 1.25.38.19.64.29.74.45.1.16.1.93-.22 1.83Z" />
        </svg>
      </a>
      <main className="flex-1 pb-6 sm:pb-0">

        {/* Hero */}
        <section>
          <HeroBanner />
        </section>

        {/* Trust bar — desktop only */}
        <div className="hidden sm:block bg-white border-b border-gray-100">
          <div className="max-w-7xl mx-auto px-6 lg:px-8">
            <div className="grid grid-cols-4 divide-x divide-gray-100">
              {[
                { icon: '🚚', title: 'Free Delivery', sub: 'On orders above ₹500' },
                { icon: '↩️', title: '7-Day Returns', sub: 'Hassle-free returns' },
                { icon: '🔒', title: 'Secure Payments', sub: 'Razorpay & COD' },
                { icon: '⚡', title: 'Fast Dispatch', sub: 'Same-day processing' },
              ].map(t => (
                <div key={t.title} className="flex items-center gap-3 px-6 py-4">
                  <span className="text-2xl">{t.icon}</span>
                  <div>
                    <p className="text-sm font-bold text-gray-800">{t.title}</p>
                    <p className="text-xs text-gray-400 mt-0.5">{t.sub}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="w-full mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-10 sm:space-y-16 max-w-7xl">

          {/* Categories */}
          {categories.length > 0 && (
            <section>
              <SectionHeader title="Shop by Category" subtitle="Browse our wide selection" href="/categories" linkLabel="All categories" />
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 sm:gap-4">
                {categories.map((c: any) => (
                  <Link key={c._id} href={`/categories?active=${c._id}`}
                    className="group flex flex-col items-center gap-2 sm:gap-3 p-3 sm:p-4 bg-white rounded-2xl border border-gray-100 hover:border-primary/30 hover:shadow-md transition-all">
                    <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-2xl overflow-hidden bg-gray-50 flex items-center justify-center border border-gray-100 group-hover:scale-105 transition-transform duration-200">
                      {c.image ? (
                        <img src={c.image} alt={c.name} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-xl font-bold text-gray-300">{c.name.charAt(0)}</span>
                      )}
                    </div>
                    <p className="text-[10px] sm:text-xs font-semibold text-gray-700 text-center leading-tight">{c.name}</p>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Recently Viewed */}
          <RecentlyViewed />

          {/* Best Sellers */}
          {bestSellers.length > 0 && (
            <section>
              <SectionHeader title="🔥 Best Sellers" subtitle="Our most popular products" href="/products?bestSeller=true" />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-5">
                {bestSellers.map((p: any) => <ProductCard key={p._id} product={p} />)}
              </div>
            </section>
          )}

          {/* Featured Products */}
          {featured.length > 0 && (
            <section>
              <SectionHeader title="Featured Products" subtitle="Handpicked just for you" href="/products" />
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
                {featured.map((p: any) => <ProductCard key={p._id} product={p} />)}
              </div>
            </section>
          )}

          {/* New Arrivals */}
          {newArrivals.length > 0 && (
            <section>
              <SectionHeader title="New Arrivals ✨" subtitle="Fresh products just added" href="/products?newArrival=true" />
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
                {newArrivals.map((p: any) => <ProductCard key={p._id} product={p} />)}
              </div>
            </section>
          )}

          {failed ? (
            <div className="py-24">
              <ReloadButton message="We couldn't load products. Please try again." label="Try again" />
            </div>
          ) : featured.length === 0 && newArrivals.length === 0 && (
            <div className="text-center py-24">
              <div className="w-20 h-20 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <svg className="w-10 h-10 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" /></svg>
              </div>
              <h3 className="text-xl font-semibold text-gray-700 mb-2">No products yet</h3>
              <p className="text-gray-400">Check back soon for amazing products!</p>
            </div>
          )}

          {/* Infinite Category Blocks */}
          {categories.length > 0 && (
            <InfiniteHomeCategories
              initialCategories={categories}
              promoProduct={newArrivals[0]}
              promoSeed={promoSeed}
            />
          )}

        </div>
      </main>
    </div>
  );
}

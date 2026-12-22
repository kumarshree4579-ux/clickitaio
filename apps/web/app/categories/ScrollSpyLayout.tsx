'use client';

import { useState, useEffect, useRef } from 'react';
import API from '../../lib/api';
import ProductCard from '../../components/ProductCard';

function CategoryProductsSection({ category }: { category: any }) {
  const [products, setProducts] = useState<any[]>(() => {
    if (typeof window !== 'undefined') {
      const cached = sessionStorage.getItem(`cat-spy-${category._id}`);
      if (cached) {
        try { return JSON.parse(cached); } catch {}
      }
    }
    return [];
  });
  const [hasFetched, setHasFetched] = useState(() => {
    if (typeof window !== 'undefined' && sessionStorage.getItem(`cat-spy-${category._id}`)) return true;
    return false;
  });
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    if (products.length > 0) {
      sessionStorage.setItem(`cat-spy-${category._id}`, JSON.stringify(products));
    }
  }, [products, category._id]);

  useEffect(() => {
    if (hasFetched) return;

    let cancelled = false;
    const fetchProducts = async () => {
      try {
        const res = await fetch(`${API}/products?limit=24&status=active&category=${category._id}`);
        if (!res.ok) throw new Error('Failed to fetch category products');
        const data = await res.json();
        if (!cancelled) setProducts(data.items || []);
      } catch (error) {
        console.error(error);
        if (!cancelled) setHasError(true);
      } finally {
        if (!cancelled) setHasFetched(true);
      }
    };

    fetchProducts();
    return () => { cancelled = true; };
  }, [category._id, hasFetched]);

  return (
    <section className="pt-2 pb-10">
      <h2 className="text-lg font-bold text-gray-800 mb-4 sticky top-0 bg-gray-50/90 backdrop-blur py-2 z-10 border-b border-gray-100">
        {category.name}
      </h2>

      {!hasFetched ? (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="bg-slate-100 animate-pulse rounded-xl h-56 w-full"></div>
          ))}
        </div>
      ) : hasError ? (
        <div className="text-center py-10 bg-white rounded-2xl border border-gray-100">
          <p className="text-gray-500 font-medium text-xs">Could not load products for this category.</p>
          <button
            onClick={() => {
              setHasError(false);
              setHasFetched(false);
            }}
            className="mt-3 px-4 py-2 rounded-lg bg-primary-light text-primary-dark text-sm font-semibold"
          >
            Try again
          </button>
        </div>
      ) : products.length > 0 ? (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3">
          {products.map((p) => (
            <ProductCard key={p._id} product={p} compact={true} />
          ))}
        </div>
      ) : (
        <div className="text-center py-10 bg-white rounded-2xl border border-gray-100">
           <span className="text-3xl text-gray-300">📦</span>
           <p className="text-gray-500 font-medium text-xs mt-2">No products are currently available in this category.</p>
        </div>
      )}
    </section>
  );
}

export default function ScrollSpyLayout({ categories }: { categories: any[] }) {
  const [activeId, setActiveId] = useState<string>(categories[0]?._id || '');
  const rightPaneRef = useRef<HTMLDivElement>(null);
  const activeCategory = categories.find((category) => category._id === activeId);

  const selectCategory = (id: string) => {
    setActiveId(id);
    rightPaneRef.current?.scrollTo({ top: 0 });
  };

  return (
    <div className="w-full max-w-[1600px] mx-auto bg-gray-50 flex flex-row min-h-[calc(100vh-62px)] sm:min-h-[calc(100vh-65px)]">
      
      {/* Left Sidebar - Categories */}
      <aside className="w-16 sm:w-1/4 lg:w-1/5 bg-white border-r border-gray-100 shrink-0 overflow-y-auto scrollbar-hide h-[calc(100vh-62px)] sm:h-[calc(100vh-65px)] sticky top-[62px] sm:top-[65px]">
        <div className="py-1 pb-24 sm:pb-4 flex flex-col gap-0.5 sm:gap-0">
          {categories.map((cat: any) => {
            const isActive = activeId === cat._id;
            return (
              <button
                key={cat._id}
                onClick={() => selectCategory(cat._id)}
                className={`w-full flex flex-col items-center justify-center px-1 py-2 sm:px-5 sm:py-4 text-xs sm:text-sm font-medium border-l-[3px] sm:border-l-4 transition-colors ${isActive
                  ? 'border-[var(--color-primary)] bg-primary-light/50 text-[var(--color-primary)]'
                  : 'border-transparent text-gray-600 hover:bg-gray-50'
                  }`}
              >
                <div className="w-9 h-9 sm:w-16 sm:h-16 rounded-full overflow-hidden bg-gray-100 mb-1 shrink-0 border border-gray-200 flex items-center justify-center">
                  {cat.image ? (
                    <img src={cat.image} alt={cat.name} className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-gray-400 text-xs font-bold uppercase">{cat.name.charAt(0)}</span>
                  )}
                </div>
                <span className="text-center text-[9px] sm:text-sm font-medium leading-tight line-clamp-2 w-full">{cat.name}</span>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Right Pane - Products */}
      <div 
        ref={rightPaneRef} 
        className="flex-1 w-[calc(100%-4rem)] sm:w-3/4 lg:w-4/5 overflow-y-auto h-[calc(100vh-62px)] sm:h-[calc(100vh-65px)] scroll-smooth relative"
      >
        <div className="p-2 sm:p-6 pb-20 sm:pb-6 relative">
          {activeCategory && <CategoryProductsSection key={activeId} category={activeCategory} />}
        </div>
      </div>

    </div>
  );
}

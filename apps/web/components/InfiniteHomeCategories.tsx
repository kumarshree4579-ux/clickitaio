'use client';

import { Fragment, useState, useEffect, useRef } from 'react';
import CategorySection from './CategorySection';
import HomePromoBlock, { type HomePromoVariant } from './HomePromoBlock';

const promoVariants: HomePromoVariant[] = ['essentials', 'categories', 'new-arrivals', 'browse'];

function getPromoOrder(seed: number, count: number): HomePromoVariant[] {
  let state = seed % 2147483647 || 1;
  const nextRandom = () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
  const order: HomePromoVariant[] = [];

  while (order.length < count) {
    const previousVariant = order[order.length - 1];
    const choices = promoVariants.filter(variant => variant !== previousVariant);
    order.push(choices[Math.floor(nextRandom() * choices.length)]);
  }

  return order;
}

export default function InfiniteHomeCategories({
  initialCategories,
  promoProduct,
  promoSeed,
}: {
  initialCategories: any[];
  promoProduct?: { images?: { url: string }[] };
  promoSeed: number;
}) {
  const [categories, setCategories] = useState<any[]>(() => {
    if (typeof window !== 'undefined') {
      const cached = sessionStorage.getItem('home-infinite-cats');
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          if (parsed && parsed.length >= initialCategories.length) return parsed;
        } catch (e) {}
      }
    }
    return initialCategories;
  });
  
  const [page, setPage] = useState(() => {
    if (typeof window !== 'undefined') {
      const cached = sessionStorage.getItem('home-infinite-page');
      if (cached) return parseInt(cached, 10);
    }
    return 2;
  });
  
  useEffect(() => {
    sessionStorage.setItem('home-infinite-cats', JSON.stringify(categories));
    sessionStorage.setItem('home-infinite-page', page.toString());
  }, [categories, page]);

  const [hasMore, setHasMore] = useState(true); // Assuming there's more if we got some initially
  const [loading, setLoading] = useState(false);
  const loaderRef = useRef<HTMLDivElement>(null);
  const promoOrder = getPromoOrder(promoSeed, Math.floor(categories.length / 2));

  useEffect(() => {
    // If the initial fetch returned fewer than 3, we probably don't have more.
    if (initialCategories.length < 3) {
      setHasMore(false);
    }
  }, [initialCategories]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !loading) {
          fetchMoreCategories();
        }
      },
      { rootMargin: '300px' }
    );

    if (loaderRef.current) observer.observe(loaderRef.current);
    return () => observer.disconnect();
  }, [hasMore, loading, page]);

  const fetchMoreCategories = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/categories?limit=3&page=${page}&parent=null`);
      if (res.ok) {
        const newCats = await res.json();
        if (newCats.length > 0) {
          setCategories(prev => [...prev, ...newCats]);
          setPage(p => p + 1);
        } else {
          setHasMore(false);
        }
        if (newCats.length < 3) {
          setHasMore(false);
        }
      } else {
        setHasMore(false);
      }
    } catch (err) {
      console.error('Failed to fetch more categories:', err);
      setHasMore(false);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="pt-4 border-t border-slate-100 mt-8 space-y-2 relative">
      {categories.map((c: any, index: number) => (
        <Fragment key={c._id}>
          <CategorySection category={c} />
          {(index + 1) % 2 === 0 && promoOrder[(index + 1) / 2 - 1] && (
            <HomePromoBlock
              variant={promoOrder[(index + 1) / 2 - 1]}
              categories={categories.slice(index - 1, index + 1)}
              product={promoProduct}
            />
          )}
        </Fragment>
      ))}
      
      {/* Infinite Scroll trigger */}
      {hasMore && (
        <div ref={loaderRef} className="h-20 flex items-center justify-center">
          <div className="animate-spin w-8 h-8 border-4 border-slate-300 border-t-slate-600 rounded-full" />
        </div>
      )}
    </div>
  );
}

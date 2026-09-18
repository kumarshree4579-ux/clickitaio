'use client';
import { useEffect, useState, useRef, useCallback } from 'react';
import RelatedProducts from './RelatedProducts';
import API from '../lib/api';

interface Category {
  _id: string;
  name: string;
}

interface Props {
  currentCategoryId: string;
  parentId?: string | null;
}

export default function InfiniteCategoryFeed({ currentCategoryId, parentId }: Props) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [visibleCount, setVisibleCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const observer = useRef<IntersectionObserver | null>(null);

  useEffect(() => {
    // Fetch sibling categories
    const parentQuery = parentId ? parentId : 'null';
    fetch(`${API}/categories?parent=${parentQuery}`)
      .then(r => r.json())
      .then((data: any[]) => {
        // Filter out the current category so we don't repeat the "More from this category" block
        const siblings = data.filter(c => c._id !== currentCategoryId);
        setCategories(siblings);
        setLoading(false);
        // Start by showing 1 category immediately
        if (siblings.length > 0) setVisibleCount(1);
      })
      .catch(() => setLoading(false));
  }, [currentCategoryId, parentId]);

  const lastElementRef = useCallback((node: HTMLDivElement) => {
    if (loading) return;
    if (observer.current) observer.current.disconnect();

    observer.current = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting && visibleCount < categories.length) {
        setVisibleCount(prev => prev + 1);
      }
    }, { rootMargin: '200px' }); // Trigger a bit before they scroll completely into view

    if (node) observer.current.observe(node);
  }, [loading, visibleCount, categories.length]);

  if (categories.length === 0 && !loading) return null;

  return (
    <div className="w-full">
      {categories.slice(0, visibleCount).map(cat => (
        <div className="border-t md:border-none border-gray-100 mt-6 pt-4 md:pt-0" key={cat._id}>
          <RelatedProducts categoryId={cat._id} categoryName={cat.name} excludeId="" />
        </div>
      ))}
      
      {/* Loader & Intersection Target */}
      {visibleCount < categories.length && (
        <div ref={lastElementRef} className="py-8 flex justify-center">
          <svg className="w-6 h-6 animate-spin text-gray-400" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
        </div>
      )}
    </div>
  );
}

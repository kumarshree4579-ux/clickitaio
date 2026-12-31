'use client';
import Link from 'next/link';
import { useSearchParams, usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import API from '../lib/api';

export type TopbarTab = {
  label: string;
  categorySlug?: string;
  categorySlugs?: string[];
  isActive?: boolean;
};

function getCategorySlugs(tab: TopbarTab): string[] {
  if (tab.categorySlugs?.length) return tab.categorySlugs;
  return tab.categorySlug ? [tab.categorySlug] : [];
}

function getTabHref(tab: TopbarTab): string {
  const categorySlugs = getCategorySlugs(tab);
  if (!categorySlugs.length) return '/products';
  return `/products?${new URLSearchParams({ category: categorySlugs.join(',') })}`;
}

export default function MobileTopbar({ initialTabs }: { initialTabs: TopbarTab[] }) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const [tabs, setTabs] = useState<TopbarTab[]>(initialTabs);

  useEffect(() => {
    const shouldShowTabs = pathname === '/'
      || ['/products', '/categories'].some(route => pathname === route || pathname.startsWith(`${route}/`));
    if (!shouldShowTabs) return;
    let active = true;
    let latestRequest = 0;
    const loadTabs = async () => {
      const request = ++latestRequest;
      try {
        const response = await fetch(`${API}/settings/public`, { cache: 'no-store' });
        if (!response.ok) throw new Error(`Failed to load storefront tabs (${response.status}).`);
        const data = await response.json();
        if (!Array.isArray(data?.topbarTabs)) throw new Error('Public settings response did not include storefront tabs.');
        if (active && request === latestRequest) {
          setTabs(data.topbarTabs.map((tab: TopbarTab) => ({ ...tab, isActive: tab.isActive !== false })));
        }
      } catch (error) {
        console.error('Failed to load topbar tabs:', error);
      }
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void loadTabs();
    };

    void loadTabs();
    window.addEventListener('focus', loadTabs);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      active = false;
      window.removeEventListener('focus', loadTabs);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [pathname]);

  const shouldShowTabs = pathname === '/'
    || ['/products', '/categories'].some(route => pathname === route || pathname.startsWith(`${route}/`));
  if (!shouldShowTabs) return null;

  const currentCat = searchParams?.get('category') || '';
  const currentCategories = currentCat.split(',').filter(Boolean).sort();
  const activeTabs = tabs.filter(t => t.isActive !== false);
  if (activeTabs.length === 0) return null;

  return (
    <>
      {/* ── Mobile: full-width scroll row ── */}
      <nav aria-label="Shop categories" className="sm:hidden border-y border-gray-100 bg-white overflow-x-auto scrollbar-hide">
        <div className="flex w-max items-center gap-2 px-3 py-2">
          {activeTabs.map((tab, i) => {
            const tabCategories = [...getCategorySlugs(tab)].sort();
            const isActive = tabCategories.length === currentCategories.length
              && tabCategories.every((category, index) => category === currentCategories[index]);
            return (
              <Link
                key={i}
                href={getTabHref(tab)}
                className={`inline-flex h-10 shrink-0 items-center justify-center rounded-full border px-4 text-sm font-semibold leading-none whitespace-nowrap transition-colors duration-200 active:scale-95 ${
                  isActive
                    ? 'border-primary bg-primary text-white shadow-sm'
                    : 'border-primary/15 bg-primary-light/40 text-gray-700 hover:border-primary/40 hover:bg-primary-light'
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </div>
      </nav>

      {/* ── Desktop: inline flex row within header ── */}
      <div className="hidden sm:flex items-center gap-1 shrink-0 overflow-x-auto scrollbar-hide max-w-[320px] lg:max-w-none">
        {activeTabs.map((tab, i) => {
          const tabCategories = [...getCategorySlugs(tab)].sort();
          const isActive = tabCategories.length === currentCategories.length
            && tabCategories.every((category, index) => category === currentCategories[index]);
          return (
            <Link
              key={i}
              href={getTabHref(tab)}
              className={`relative px-3 py-1.5 text-[13px] font-bold whitespace-nowrap rounded-lg transition-all duration-200 ${
                isActive
                  ? 'text-primary bg-primary-light'
                  : 'text-gray-500 hover:text-gray-900 hover:bg-gray-50'
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>
    </>
  );
}

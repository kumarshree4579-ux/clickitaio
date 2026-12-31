'use client';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, useCallback } from 'react';
import { clearAdminSession, type AdminRole } from '../lib/auth';

interface MenuLink {
  href: string;
  label: string;
}

interface MenuItem {
  label: string;
  href?: string;
  icon: string;
  links?: MenuLink[];
  prefixes?: string[];
}

const menuItems: MenuItem[] = [
  {
    label: 'Dashboard',
    href: '/dashboard',
    icon: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6',
  },
  {
    label: 'Orders',
    icon: 'M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z',
    prefixes: ['/dashboard/orders', '/dashboard/carts'],
    links: [
      { href: '/dashboard/orders?status=running', label: 'Running Orders' },
      { href: '/dashboard/orders', label: 'All Orders' },
      { href: '/dashboard/orders?status=received', label: 'Received' },
      { href: '/dashboard/orders?status=accepted', label: 'Accepted' },
      { href: '/dashboard/orders?status=processing', label: 'Processing' },
      { href: '/dashboard/orders?status=packing', label: 'Assigned for packing' },
      { href: '/dashboard/orders?status=packed', label: 'Packed' },
      { href: '/dashboard/orders?status=assigned_delivery', label: 'Assigned for delivery' },
      { href: '/dashboard/orders?status=out_for_delivery', label: 'Out for Delivery' },
      { href: '/dashboard/orders?status=completed', label: 'Completed' },
      { href: '/dashboard/orders?status=cancelled', label: 'Cancelled' },
      { href: '/dashboard/carts', label: 'All Carts' },
      { href: '/dashboard/carts?status=abandoned', label: 'Abandoned Carts' },
    ],
  },
  {
    label: 'Products',
    icon: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4',
    prefixes: [
      '/dashboard/categories',
      '/dashboard/brands',
      '/dashboard/products',
      '/dashboard/inventory',
      '/dashboard/tabs',
      '/dashboard/media',
      '/dashboard/import',
    ],
    links: [
      { href: '/dashboard/categories', label: 'Category' },
      { href: '/dashboard/brands', label: 'Brand' },
      { href: '/dashboard/products', label: 'Products' },
      { href: '/dashboard/inventory', label: 'Inventory' },
      { href: '/dashboard/tabs', label: 'Storefront Navigation' },
      { href: '/dashboard/media', label: 'Media Gallery' },
      { href: '/dashboard/import', label: 'Bulk Import' },
    ],
  },
  {
    label: 'Customers',
    icon: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z',
    prefixes: ['/dashboard/customers'],
    links: [{ href: '/dashboard/customers', label: 'All Customers' }],
  },
  {
    label: 'Reports',
    icon: 'M3 3v18h18M18 17V9M13 17V5M8 17v-3',
    prefixes: ['/dashboard/reports'],
    links: [
      { href: '/dashboard/reports/search-trends', label: 'Search Trends' },
      { href: '/dashboard/reports', label: 'Overview' },
    ],
  },
  {
    label: 'System & Content',
    icon: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z M15 12a3 3 0 11-6 0 3 3 0 016 0z',
    prefixes: [
      '/dashboard/settings',
      '/dashboard/users',
      '/dashboard/banners',
      '/dashboard/coupons',
      '/dashboard/reviews',
      '/dashboard/notifications',
      '/dashboard/pages',
    ],
    links: [
      { href: '/dashboard/settings', label: 'Settings' },
      { href: '/dashboard/users', label: 'Staff & Users' },
      { href: '/dashboard/banners', label: 'Banners' },
      { href: '/dashboard/coupons', label: 'Coupons' },
      { href: '/dashboard/reviews', label: 'Reviews' },
      { href: '/dashboard/notifications', label: 'Notifications' },
      { href: '/dashboard/pages', label: 'CMS Pages' },
    ],
  },
];

function NavIcon({ d, className = 'w-6 h-6' }: { d: string; className?: string }) {
  return (
    <svg className={`${className} shrink-0`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d={d} />
    </svg>
  );
}

function canSeeGroup(role: AdminRole | null | undefined, label: string): boolean {
  if (!role) return false;
  if (role === 'super_admin') return true;
  if (role === 'order_manager') return ['Dashboard', 'Orders', 'Customers'].includes(label);
  if (role === 'inventory_staff') return ['Dashboard', 'Products'].includes(label);
  return false;
}

export default function Sidebar({
  onClose,
  userRole,
}: {
  onClose?: () => void;
  userRole?: AdminRole | null;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();

  const isLinkActive = useCallback(
    (href: string) => {
      const [linkPath, linkQuery] = href.split('?');
      if (pathname !== linkPath) return false;
      if (!linkQuery) {
        if (linkPath === '/dashboard/orders' || linkPath === '/dashboard/carts') {
          const status = searchParams.get('status');
          return !status || (linkPath === '/dashboard/carts' && status === 'all');
        }
        return true;
      }
      const targetParams = new URLSearchParams(linkQuery);
      for (const [key, value] of targetParams.entries()) {
        if (searchParams.get(key) !== value) return false;
      }
      return true;
    },
    [pathname, searchParams],
  );

  const getActivePrimaryLabel = useCallback(() => {
    for (const item of menuItems) {
      if (item.href && pathname === item.href) return item.label;
      if (item.links?.some(l => isLinkActive(l.href))) return item.label;
    }
    for (const item of menuItems) {
      if (item.prefixes?.some(prefix => pathname.startsWith(prefix))) return item.label;
    }
    return 'Dashboard';
  }, [isLinkActive, pathname]);

  const activePrimary = getActivePrimaryLabel();
  const activeItem = menuItems.find(i => i.label === activePrimary);
  const defaultOpenGroup = activeItem?.links ? activePrimary : null;

  const [menuOverride, setMenuOverride] = useState<{ routeKey: string; openGroup: string | null } | null>(null);
  const openSubMenu =
    menuOverride && menuOverride.routeKey === activePrimary ? menuOverride.openGroup : defaultOpenGroup;

  const handlePrimaryClick = (item: MenuItem) => {
    if (item.href) {
      setMenuOverride({ routeKey: activePrimary, openGroup: null });
      if (onClose && !item.links) onClose();
    } else if (item.links && item.links.length > 0) {
      if (openSubMenu !== item.label) {
        setMenuOverride({ routeKey: activePrimary, openGroup: item.label });
        router.push(item.links[0].href);
      } else {
        setMenuOverride({ routeKey: activePrimary, openGroup: null });
      }
    }
  };

  const activeGroup = menuItems.find(i => i.label === openSubMenu);

  function logout() {
    clearAdminSession();
    router.push('/login');
  }

  return (
    <div className="flex h-full bg-white relative z-30">
      {/* Primary Sidebar (Icons only) */}
      <aside className="w-20 shrink-0 flex flex-col items-center py-5 h-full relative z-20 bg-white border-r border-gray-100">
        {/* Logo */}
        <Link
          href="/dashboard"
          aria-label="Clickit dashboard"
          className="mb-8 w-11 h-11 rounded-xl overflow-hidden border border-gray-100 shadow-sm transition-transform hover:scale-105"
        >
          <Image src="/unnamed.webp" alt="Clickit" width={44} height={44} className="w-full h-full object-contain" />
        </Link>

        {/* Primary Links */}
        <div className="flex-1 w-full flex flex-col items-center gap-4 px-2">
          {menuItems
            .filter(item => canSeeGroup(userRole, item.label))
            .map(item => {
              const isActive = activePrimary === item.label;
              return (
                <div key={item.label} className="w-full relative group">
                  {item.href ? (
                    <Link
                      href={item.href}
                      onClick={() => handlePrimaryClick(item)}
                      className={`flex flex-col items-center justify-center p-3 rounded-2xl transition-all duration-200 ${
                        isActive ? 'bg-green-50 text-green-700 shadow-sm' : 'text-gray-400 hover:text-green-600 hover:bg-gray-50'
                      }`}
                    >
                      <NavIcon d={item.icon} />
                      <span className="text-[10px] font-semibold mt-1 tracking-wide">{item.label}</span>
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handlePrimaryClick(item)}
                      className={`w-full flex flex-col items-center justify-center p-3 rounded-2xl transition-all duration-200 ${
                        isActive || openSubMenu === item.label
                          ? 'bg-green-50 text-green-700 shadow-sm'
                          : 'text-gray-400 hover:text-green-600 hover:bg-gray-50'
                      }`}
                    >
                      <NavIcon d={item.icon} />
                      <span className="text-[10px] font-semibold mt-1 tracking-wide text-center leading-tight truncate w-full">
                        {item.label}
                      </span>
                    </button>
                  )}
                </div>
              );
            })}
        </div>

        {/* Logout */}
        <div className="mt-auto px-2 w-full pt-4">
          <button
            type="button"
            onClick={logout}
            aria-label="Sign out"
            className="w-full flex flex-col items-center justify-center p-3 rounded-2xl text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors"
          >
            <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
          </button>
        </div>
      </aside>

      {/* Secondary Sliding Sidebar */}
      <div
        className={`bg-gray-50 overflow-hidden transition-all duration-300 ease-in-out border-r border-gray-200 flex flex-col h-full shadow-sm ${
          openSubMenu ? 'w-56 opacity-100' : 'w-0 opacity-0 border-none'
        }`}
      >
        {activeGroup && (
          <>
            <div className="px-5 h-16 flex items-center justify-between border-b border-gray-200 shrink-0 sticky top-0 bg-gray-50 z-10 w-56">
              <h2 className="text-gray-800 font-bold text-sm tracking-wide uppercase">{activeGroup.label}</h2>
              <button
                type="button"
                aria-label="Close submenu"
                onClick={() => setMenuOverride({ routeKey: activePrimary, openGroup: null })}
                className="text-gray-400 hover:text-gray-600 transition-colors bg-white hover:bg-gray-100 shadow-sm border border-gray-200 p-1.5 rounded-lg"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto no-scrollbar py-4 px-3 space-y-1 w-56">
              {activeGroup.links?.map(link => {
                const isActive = isLinkActive(link.href);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => {
                      if (window.innerWidth < 1024 && onClose) onClose();
                    }}
                    className={`block py-2.5 px-3 rounded-xl text-[13px] font-medium transition-all ${
                      isActive ? 'bg-white text-indigo-600 shadow-sm ring-1 ring-gray-200' : 'text-gray-500 hover:text-gray-800 hover:bg-white/50'
                    }`}
                  >
                    {link.label}
                  </Link>
                );
              })}
            </div>
          </>
        )}
      </div>

      <style jsx>{`
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>
    </div>
  );
}

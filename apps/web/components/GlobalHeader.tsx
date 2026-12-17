'use client';

import { usePathname } from 'next/navigation';
import Header from './Header';
import type { TopbarTab } from './MobileTopbar';

export default function GlobalHeader({ topbarTabs }: { topbarTabs: TopbarTab[] }) {
  const pathname = usePathname();

  // Don't show the global header on authentication pages or dedicated full-screen app pages
  const hiddenPaths = ['/login', '/register', '/cart', '/orders', '/account'];
  
  if (hiddenPaths.some(p => pathname === p || pathname.startsWith(`${p}/`))) {
    return null;
  }

  return <Header topbarTabs={topbarTabs} />;
}

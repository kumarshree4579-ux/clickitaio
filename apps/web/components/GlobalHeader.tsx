'use client';

import { usePathname } from 'next/navigation';
import Header from './Header';

export default function GlobalHeader() {
  const pathname = usePathname();

  // Don't show the global header on authentication pages or dedicated full-screen app pages
  const hiddenPaths = ['/login', '/register', '/cart', '/orders', '/account'];
  
  if (hiddenPaths.some(p => pathname === p || pathname.startsWith(`${p}/`))) {
    return null;
  }

  return <Header />;
}

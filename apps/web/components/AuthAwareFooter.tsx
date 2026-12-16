'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useSyncExternalStore } from 'react';

const authRequiredPaths = ['/account', '/orders', '/wishlist', '/checkout'];

function requiresAuthentication(pathname: string): boolean {
  return authRequiredPaths.some(path => pathname === path || pathname.startsWith(`${path}/`));
}

function subscribeToAuthChanges(onChange: () => void) {
  window.addEventListener('storage', onChange);
  return () => window.removeEventListener('storage', onChange);
}

function hasAuthToken(): boolean {
  return Boolean(localStorage.getItem('token'));
}

export default function AuthAwareFooter({ children }: { children: ReactNode }) {
  const pathname = usePathname() || '';
  const authenticated = useSyncExternalStore(subscribeToAuthChanges, hasAuthToken, () => false);

  if (requiresAuthentication(pathname) && !authenticated) return null;
  return <>{children}</>;
}

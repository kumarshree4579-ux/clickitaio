import { NextRequest, NextResponse } from 'next/server';
import { canAccessDashboardPath, isAdminRole } from './lib/auth';

function decodeJwtPayload(token: string): { role?: unknown; exp?: unknown } | null {
  try {
    const parts = decodeURIComponent(token).split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const json = atob(padded);
    const parsed = JSON.parse(json) as unknown;
    return typeof parsed === 'object' && parsed !== null
      ? (parsed as { role?: unknown; exp?: unknown })
      : null;
  } catch {
    return null;
  }
}

function redirectToLogin(request: NextRequest, clearCookies = false): NextResponse {
  const response = NextResponse.redirect(new URL('/login', request.url));
  if (clearCookies) {
    response.cookies.delete('token');
    response.cookies.delete('refreshToken');
  }
  return response;
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get('token')?.value;
  const refreshToken = request.cookies.get('refreshToken')?.value;

  if (!token && !refreshToken) {
    return redirectToLogin(request);
  }

  if (token) {
    const payload = decodeJwtPayload(token);
    if (!payload) {
      if (!refreshToken) return redirectToLogin(request, true);
      return NextResponse.next();
    }

    if (!isAdminRole(payload.role)) {
      return redirectToLogin(request, true);
    }

    const isExpired = typeof payload.exp === 'number' && Date.now() >= payload.exp * 1000;
    if (isExpired && !refreshToken) {
      return redirectToLogin(request, true);
    }

    if (!isExpired && !canAccessDashboardPath(payload.role, pathname)) {
      return NextResponse.redirect(new URL('/dashboard', request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard/:path*'],
};

export const ADMIN_ROLES = ['super_admin', 'order_manager', 'inventory_staff'] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export interface AdminUser {
  id: string;
  _id?: string;
  name?: string;
  email?: string;
  mobile?: string;
  role: AdminRole;
}

export function isAdminRole(role: unknown): role is AdminRole {
  return typeof role === 'string' && (ADMIN_ROLES as readonly string[]).includes(role);
}

export function getRoleLabel(role?: string | null): string {
  switch (role) {
    case 'super_admin':
      return 'Super Admin';
    case 'order_manager':
      return 'Order Manager';
    case 'inventory_staff':
      return 'Inventory Staff';
    default:
      return 'Staff';
  }
}

export function getStoredAdminUser(): AdminUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('user');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AdminUser> | null;
    if (!parsed || typeof parsed !== 'object' || !isAdminRole(parsed.role)) {
      return null;
    }
    return parsed as AdminUser;
  } catch {
    return null;
  }
}

function cookieSecuritySuffix(): string {
  if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
    return '; Secure';
  }
  return '';
}

export function setAdminSessionCookies(accessToken: string, refreshToken?: string): void {
  if (typeof document === 'undefined') return;
  const secure = cookieSecuritySuffix();
  document.cookie = `token=${encodeURIComponent(accessToken)}; path=/; SameSite=Strict; max-age=604800${secure}`;
  if (refreshToken) {
    document.cookie = `refreshToken=${encodeURIComponent(refreshToken)}; path=/; SameSite=Strict; max-age=604800${secure}`;
  }
}

export function clearAdminSession(): void {
  if (typeof window !== 'undefined') {
    localStorage.removeItem('token');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
  }
  if (typeof document !== 'undefined') {
    const secure = cookieSecuritySuffix();
    document.cookie = `token=; path=/; SameSite=Strict; max-age=0${secure}`;
    document.cookie = `refreshToken=; path=/; SameSite=Strict; max-age=0${secure}`;
  }
}

export function canAccessDashboardPath(role: AdminRole, pathname: string): boolean {
  if (role === 'super_admin') return true;
  if (pathname === '/dashboard') return true;

  if (role === 'order_manager') {
    return (
      pathname.startsWith('/dashboard/orders') ||
      pathname.startsWith('/dashboard/carts') ||
      pathname.startsWith('/dashboard/customers')
    );
  }

  if (role === 'inventory_staff') {
    return (
      pathname.startsWith('/dashboard/categories') ||
      pathname.startsWith('/dashboard/brands') ||
      pathname.startsWith('/dashboard/products') ||
      pathname.startsWith('/dashboard/inventory') ||
      pathname.startsWith('/dashboard/media') ||
      pathname.startsWith('/dashboard/import')
    );
  }

  return false;
}

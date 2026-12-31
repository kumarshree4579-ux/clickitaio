import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { isAdminRole } from '../lib/auth';

function decodeTokenRole(token?: string): string | null {
  if (!token) return null;
  try {
    const parts = decodeURIComponent(token).split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const payload = JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as { role?: unknown };
    return typeof payload.role === 'string' ? payload.role : null;
  } catch {
    return null;
  }
}

export default async function RootPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get('token')?.value;
  const hasRefreshToken = cookieStore.has('refreshToken');
  const role = decodeTokenRole(token);

  if (token) {
    redirect(isAdminRole(role) ? '/dashboard' : '/login');
  }

  redirect(hasRefreshToken ? '/dashboard' : '/login');
}

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

export default async function RootPage() {
  const cookieStore = await cookies();
  const isLoggedIn = cookieStore.has('token') || cookieStore.has('refreshToken');
  redirect(isLoggedIn ? '/dashboard' : '/login');
}

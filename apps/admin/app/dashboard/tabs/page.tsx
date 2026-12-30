'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function TabsPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/dashboard/settings?tab=appearance');
  }, [router]);

  return (
    <div className="flex h-64 items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" />
    </div>
  );
}

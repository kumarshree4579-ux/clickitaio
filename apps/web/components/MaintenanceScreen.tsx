'use client';
import { useState } from 'react';
import Image from 'next/image';

export default function MaintenanceScreen({ message }: { message: string }) {
  const [checking, setChecking] = useState(false);
  const [open, setOpen] = useState(false);

  async function checkNow() {
    setChecking(true);
    setOpen(false);
    try {
      const res = await fetch('/api/settings/public', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as { maintenanceMode?: boolean };
        if (!data.maintenanceMode) {
          window.location.reload();
          return;
        }
      }
      setOpen(true);
    } catch {
      setOpen(true);
    } finally {
      setChecking(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <Image src="/unnamed.webp" alt="Clickit" width={64} height={64} className="mb-8 h-16 w-16 rounded-2xl object-contain" />
      <div className="max-w-lg rounded-3xl border border-gray-100 bg-white p-8 shadow-xl sm:p-12">
        <span className="inline-flex rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-amber-700">
          Store temporarily unavailable
        </span>
        <h1 className="mt-5 text-3xl font-bold text-gray-900">We will be back soon</h1>
        <p className="mt-3 text-sm leading-6 text-gray-600">{message}</p>
        <button
          type="button"
          onClick={() => void checkNow()}
          disabled={checking}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-gray-900 px-6 py-3 text-sm font-bold text-white hover:bg-gray-700 disabled:opacity-50 transition-colors"
        >
          {checking ? (
            <><span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> Checking...</>
          ) : (
            <><svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg> Check Now</>
          )}
        </button>
        {open && (
          <p className="mt-3 text-xs text-gray-400">Store is still unavailable. Please try again later.</p>
        )}
      </div>
    </main>
  );
}

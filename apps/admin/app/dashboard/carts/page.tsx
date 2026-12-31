/* eslint-disable @next/next/no-img-element */
'use client';
import { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { apiFetch } from '../../../lib/apiFetch';

interface CartProduct {
  _id?: string;
  name?: string;
  images?: { url?: string }[];
  sellingPrice?: number;
}

interface CartItem {
  product?: CartProduct | string | null;
  quantity?: number;
  price?: number;
}

interface CartRecord {
  _id: string;
  user?: { name?: string; email?: string; phone?: string } | string | null;
  guestId?: string;
  items?: CartItem[];
  totalAmount?: number;
  lastActive: string;
  isAbandoned: boolean;
}

function CartsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const status = searchParams.get('status') || 'all';
  const page = parseInt(searchParams.get('page') || '1', 10);
  const queryKey = `${status}:${page}`;

  const [carts, setCarts] = useState<CartRecord[]>([]);
  const [loadedQueryKey, setLoadedQueryKey] = useState('');
  const [error, setError] = useState('');
  const loading = loadedQueryKey !== queryKey;
  const [totalPages, setTotalPages] = useState(1);

  useEffect(() => {
    let active = true;
    async function fetchCarts() {
      try {
        const res = await apiFetch(`/carts/admin?status=${status}&page=${page}&limit=20`);
        const data = (await res.json().catch(() => ({}))) as {
          carts?: CartRecord[];
          totalPages?: number;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || 'Could not load carts.');
        if (active) {
          setCarts(Array.isArray(data.carts) ? data.carts : []);
          setTotalPages(data.totalPages || 1);
          setError('');
        }
      } catch (err) {
        if (active) {
          console.error(err);
          setError(err instanceof Error ? err.message : 'Could not load carts.');
        }
      } finally {
        if (active) setLoadedQueryKey(queryKey);
      }
    }
    void fetchCarts();
    return () => {
      active = false;
    };
  }, [page, queryKey, status]);

  const tabs = [
    { value: 'all', label: 'All Carts' },
    { value: 'active', label: 'Active Carts' },
    { value: 'abandoned', label: 'Abandoned Carts' },
  ];

  const fmt = (n: number) => n.toLocaleString('en-IN');
  const formatDate = (d: string) => new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">User Carts</h1>
          <p className="text-sm text-gray-500 mt-1">Monitor live and abandoned carts</p>
        </div>

        <div className="flex bg-gray-100 p-1 rounded-xl w-max">
          {tabs.map(t => (
            <button
              key={t.value}
              type="button"
              onClick={() => router.push(`/dashboard/carts?status=${t.value}`)}
              className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${status === t.value ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-gray-600">
            <thead className="bg-gray-50/50 border-b border-gray-200 text-gray-500 font-medium">
              <tr>
                <th className="px-6 py-4">User / Guest</th>
                <th className="px-6 py-4">Items</th>
                <th className="px-6 py-4">Total Value</th>
                <th className="px-6 py-4">Last Active</th>
                <th className="px-6 py-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr><td colSpan={5} className="px-6 py-12 text-center text-gray-400">Loading...</td></tr>
              ) : carts.length === 0 ? (
                <tr><td colSpan={5} className="px-6 py-12 text-center text-gray-400">No carts found.</td></tr>
              ) : (
                carts.map(cart => {
                  const items = Array.isArray(cart.items) ? cart.items : [];
                  const totalQuantity = items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
                  const user = cart.user && typeof cart.user === 'object' ? cart.user : null;

                  return (
                    <tr key={cart._id} className="hover:bg-gray-50/50 transition-colors">
                      <td className="px-6 py-4">
                        {user ? (
                          <div>
                            <div className="font-semibold text-gray-900">{user.name || 'Registered User'}</div>
                            <div className="text-xs text-gray-500">{user.email || user.phone}</div>
                          </div>
                        ) : (
                          <div>
                            <div className="font-medium text-gray-600">Guest User</div>
                            <div className="text-xs text-gray-400 font-mono">{cart.guestId}</div>
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <div className="min-w-[220px] space-y-2">
                          {items.slice(0, 3).map((item, i) => {
                            const product = item.product && typeof item.product === 'object' ? item.product : null;
                            const productName = product?.name || 'Product unavailable';
                            const imageUrl = product?.images?.[0]?.url;
                            const price = Number(item.price ?? product?.sellingPrice) || 0;
                            return (
                              <div key={i} className="flex items-center gap-2">
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gray-100 text-[9px] text-gray-400">
                                  {imageUrl ? <img src={imageUrl} alt={productName} className="h-full w-full object-cover" /> : 'No image'}
                                </div>
                                <div className="min-w-0">
                                  <p className="max-w-40 truncate text-xs font-medium text-gray-700" title={productName}>{productName}</p>
                                  <p className="text-[11px] text-gray-400">{Number(item.quantity) || 0} × ₹{fmt(price)}</p>
                                </div>
                              </div>
                            );
                          })}
                          {items.length > 3 && (
                            <p className="text-xs font-medium text-gray-500">+{items.length - 3} more products</p>
                          )}
                          <p className="text-xs text-gray-400">
                            {totalQuantity} units · {items.length} {items.length === 1 ? 'product' : 'products'}
                          </p>
                        </div>
                      </td>
                      <td className="px-6 py-4 font-semibold text-gray-800">₹{fmt(Number(cart.totalAmount) || 0)}</td>
                      <td className="px-6 py-4 whitespace-nowrap">{formatDate(cart.lastActive)}</td>
                      <td className="px-6 py-4">
                        {cart.isAbandoned ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800 border border-red-200">
                            Abandoned
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800 border border-green-200">
                            Active
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {totalPages > 1 && (
        <div className="flex justify-center mt-6 gap-2">
          <button
            type="button"
            disabled={page === 1}
            onClick={() => router.push(`/dashboard/carts?status=${status}&page=${page - 1}`)}
            className="px-4 py-2 bg-white border border-gray-200 rounded-lg text-sm disabled:opacity-50"
          >
            Previous
          </button>
          <span className="flex items-center px-4 text-sm text-gray-500">Page {page} of {totalPages}</span>
          <button
            type="button"
            disabled={page === totalPages}
            onClick={() => router.push(`/dashboard/carts?status=${status}&page=${page + 1}`)}
            className="px-4 py-2 bg-white border border-gray-200 rounded-lg text-sm disabled:opacity-50"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}

export default function CartsPage() {
  return (
    <Suspense fallback={<div className="p-6 max-w-6xl mx-auto animate-pulse"><div className="h-8 bg-gray-200 rounded w-1/4 mb-4" /><div className="h-64 bg-gray-100 rounded-2xl" /></div>}>
      <CartsPageContent />
    </Suspense>
  );
}

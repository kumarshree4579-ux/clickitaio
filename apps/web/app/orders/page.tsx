'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { apiFetch } from '../../lib/apiFetch';

interface OrderItem {
  name: string;
  image?: string;
  qty: number;
}

interface CustomerOrder {
  _id: string;
  orderNumber: string;
  createdAt: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  total: number;
  estimatedDeliveryAt?: string;
  items: OrderItem[];
}

const STATUS_STYLE: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  received: 'bg-primary-light text-primary-dark border-primary-light',
  confirmed: 'bg-primary-light text-primary-dark border-primary-light',
  accepted: 'bg-primary-light text-primary-dark border-primary-light',
  processing: 'bg-blue-50 text-blue-700 border-blue-200',
  packing: 'bg-blue-50 text-blue-700 border-blue-200',
  packed: 'bg-blue-50 text-blue-700 border-blue-200',
  assigned_delivery: 'bg-violet-50 text-violet-700 border-violet-200',
  shipped: 'bg-violet-50 text-violet-700 border-violet-200',
  out_for_delivery: 'bg-orange-50 text-orange-700 border-orange-200',
  delivered: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  cancelled: 'bg-red-50 text-red-700 border-red-200',
  returned: 'bg-gray-100 text-gray-700 border-gray-200',
  refunded: 'bg-gray-100 text-gray-700 border-gray-200',
};

const STATUS_LABEL: Record<string, string> = {
  pending: 'Payment pending',
  received: 'Order received',
  assigned_delivery: 'Assigned for delivery',
  out_for_delivery: 'Out for delivery',
};

export default function OrdersPage() {
  const router = useRouter();
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    let active = true;
    if (!localStorage.getItem('token')) {
      router.push('/login');
      return () => { active = false; };
    }

    apiFetch(showHistory ? '/orders?limit=100' : '/orders?status=running&limit=100')
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "We couldn't load your orders.");
        if (active) setOrders(Array.isArray(data.items) ? data.items : []);
      })
      .catch(err => {
        if (active) setError(err instanceof Error ? err.message : "We couldn't load your orders.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [retry, router, showHistory]);

  return (
    <div className="min-h-screen bg-gray-50 pb-[calc(4rem+env(safe-area-inset-bottom))] sm:pb-12">
      <header className="sticky top-0 z-40 border-b border-gray-100 bg-white shadow-sm">
        <div className="mx-auto flex h-14 max-w-2xl items-center gap-3 px-4 sm:px-6">
          <Link href="/account" aria-label="Back to account" className="flex h-9 w-9 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100">
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 19l-7-7 7-7" />
            </svg>
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="text-[17px] font-bold tracking-tight text-gray-900">My Orders</h1>
          </div>
          {!loading && !error && (
            <span className="rounded-full bg-primary-light px-3 py-1 text-xs font-semibold text-primary-dark">
              {orders.length} {orders.length === 1 ? 'order' : 'orders'}
            </span>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-4 px-3 py-4 sm:px-4 sm:py-6">
        <p className="px-1 text-sm text-gray-500">View your active purchases or browse your order history.</p>

        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-gray-100 bg-white p-1.5 shadow-sm" role="group" aria-label="Order list">
          <button
            type="button"
            aria-pressed={!showHistory}
            onClick={() => { setShowHistory(false); setError(''); setLoading(true); }}
            className={`min-h-11 rounded-xl px-3 py-2 text-sm font-bold transition-colors ${!showHistory ? 'bg-primary text-white shadow-sm' : 'text-gray-600 hover:bg-gray-50'}`}
          >
            Running orders
          </button>
          <button
            type="button"
            aria-pressed={showHistory}
            onClick={() => { setShowHistory(true); setError(''); setLoading(true); }}
            className={`min-h-11 rounded-xl px-3 py-2 text-sm font-bold transition-colors ${showHistory ? 'bg-primary text-white shadow-sm' : 'text-gray-600 hover:bg-gray-50'}`}
          >
            Order history
          </button>
        </div>

        {loading ? (
          <div className="space-y-3" aria-label="Loading orders">
            {[1, 2, 3].map(index => (
              <div key={index} className="animate-pulse rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
                <div className="mb-4 h-4 w-1/3 rounded bg-gray-200" />
                <div className="h-12 rounded bg-gray-100" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div role="alert" className="rounded-2xl border border-red-100 bg-white p-6 text-center shadow-sm">
            <p className="text-sm font-medium text-red-700">{error}</p>
            <button
              onClick={() => { setError(''); setLoading(true); setRetry(value => value + 1); }}
              className="mt-4 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark"
            >
              Try again
            </button>
          </div>
        ) : orders.length === 0 ? (
          <div className="rounded-2xl border border-gray-100 bg-white px-5 py-12 text-center shadow-sm">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary-light text-primary">
              <svg className="h-8 w-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.3 2.3c-.6.6-.2 1.7.7 1.7H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
              </svg>
            </div>
            <h2 className="text-lg font-bold text-gray-900">No orders yet</h2>
            <p className="mt-1 text-sm text-gray-500">
              {showHistory ? 'Your orders will appear here after checkout.' : 'You have no running orders right now.'}
            </p>
            <Link href="/products" className="mt-5 inline-flex rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark">
              Browse products
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {orders.map(order => (
              <article key={order._id} className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-4 py-3 sm:px-5">
                  <div>
                    <p className="text-sm font-bold text-gray-900">Order #{order.orderNumber}</p>
                    <p className="mt-0.5 text-xs text-gray-500">
                      {new Date(order.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold capitalize ${STATUS_STYLE[order.status] || 'border-gray-200 bg-gray-50 text-gray-700'}`}>
                      {STATUS_LABEL[order.status] || order.status.replace(/_/g, ' ')}
                    </span>
                    <p className="mt-1 text-[11px] font-medium text-gray-500">
                      {order.paymentMethod === 'cod' ? 'Cash on delivery' : order.paymentMethod === 'razorpay' ? 'Online payment' : order.paymentMethod}
                      {' · '}
                      <span className={order.paymentStatus === 'paid' ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-700'}>
                        {order.paymentStatus === 'paid' ? 'Paid' : order.paymentStatus === 'pending' && order.paymentMethod === 'cod' ? 'Cash due' : order.paymentStatus}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 px-4 py-4 sm:px-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-gray-100 bg-gray-50">
                      {order.items?.[0]?.image
                        ? <img src={order.items[0].image} alt="" className="h-full w-full object-contain p-1" />
                        : <span className="text-xl text-gray-300">📦</span>}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-gray-800">{order.items?.[0]?.name || 'Order items'}</p>
                      <p className="mt-0.5 text-xs text-gray-500">
                        {order.items?.length || 0} item{order.items?.length === 1 ? '' : 's'}
                        {order.items?.[0]?.qty > 1 ? ` · Qty ${order.items[0].qty}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">Total</p>
                    <p className="font-bold text-gray-900">₹{order.total?.toLocaleString('en-IN')}</p>
                  </div>
                </div>

                {order.estimatedDeliveryAt && !['delivered', 'completed', 'cancelled', 'returned', 'refunded', 'abandoned'].includes(order.status) && (
                  <div className="mx-4 mb-3 flex items-center gap-2 rounded-xl bg-primary-light/50 px-3 py-2 text-xs font-semibold text-primary-dark sm:mx-5">
                    <span aria-hidden="true">⏱️</span>
                    Estimated delivery {new Date(order.estimatedDeliveryAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </div>
                )}

                <div className="border-t border-gray-100 px-4 py-3 sm:px-5">
                  <Link href={`/orders/${order._id}`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-dark hover:text-primary">
                    Track order
                    <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

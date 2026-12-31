'use client';
import { useEffect, useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import { apiFetch } from '../../lib/apiFetch';
import { getStoredAdminUser, type AdminRole } from '../../lib/auth';

interface DashboardSummary {
  today: { orders: number; sales: number };
  month: { orders: number; sales: number };
  orders: { total: number; active: number; pending: number; delivered: number; cancelled: number };
  products: { total: number; outOfStock: number; lowStock: number };
  customers: number;
}

interface CatalogSummary {
  products: { total: number; inactive: number; outOfStock: number; lowStock: number };
  categories: number;
  brands: number;
}

interface OrderRow {
  _id: string;
  orderNumber: string;
  status: string;
  total: number;
  customer?: { email?: string; name?: string };
}

interface LowStockProduct {
  _id: string;
  name: string;
  stock: number;
  minStock?: number;
}

interface RecentProduct {
  _id: string;
  name: string;
  sku: string;
  stock: number;
  status: string;
}

interface CustomerRow {
  _id: string;
  name?: string;
  email?: string;
  mobile?: string;
  createdAt: string;
}

const STATUS_COLOR: Record<string, string> = {
  pending: 'bg-yellow-100 text-yellow-700',
  received: 'bg-yellow-100 text-yellow-700',
  confirmed: 'bg-blue-100 text-blue-700',
  accepted: 'bg-blue-100 text-blue-700',
  processing: 'bg-purple-100 text-purple-700',
  packing: 'bg-indigo-100 text-indigo-700',
  packed: 'bg-indigo-100 text-indigo-700',
  assigned_delivery: 'bg-orange-100 text-orange-700',
  shipped: 'bg-purple-100 text-purple-700',
  out_for_delivery: 'bg-orange-100 text-orange-700',
  delivered: 'bg-emerald-100 text-emerald-700',
  completed: 'bg-emerald-100 text-emerald-700',
  cancelled: 'bg-red-100 text-red-700',
  returned: 'bg-gray-100 text-gray-600',
  refunded: 'bg-gray-100 text-gray-600',
  abandoned: 'bg-gray-200 text-gray-500',
};

async function readJsonSafe<T>(res: Response): Promise<T | null> {
  if (!res.ok) return null;
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export default function DashboardPage() {
  const [role, setRole] = useState<AdminRole | null>(null);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [catalogSummary, setCatalogSummary] = useState<CatalogSummary | null>(null);
  const [newOrders, setNewOrders] = useState<OrderRow[]>([]);
  const [runningOrders, setRunningOrders] = useState<OrderRow[]>([]);
  const [runningOrdersTotal, setRunningOrdersTotal] = useState(0);
  const [completedOrders, setCompletedOrders] = useState<OrderRow[]>([]);
  const [cancelledOrders, setCancelledOrders] = useState<OrderRow[]>([]);
  const [lowStock, setLowStock] = useState<LowStockProduct[]>([]);
  const [recentProducts, setRecentProducts] = useState<RecentProduct[]>([]);
  const [recentCustomers, setRecentCustomers] = useState<CustomerRow[]>([]);
  const [error, setError] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const fetchDashboardData = useCallback((activeRole: AdminRole) => {
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const signal = controller.signal;

    if (activeRole === 'inventory_staff') {
      Promise.all([
        apiFetch('/reports/catalog-summary', { signal }).then(r => readJsonSafe<CatalogSummary>(r)),
        apiFetch('/reports/low-stock-products?limit=5', { signal }).then(r => readJsonSafe<LowStockProduct[]>(r)),
        apiFetch('/products?limit=5&status=all', { signal }).then(r => readJsonSafe<{ items?: RecentProduct[] }>(r)),
      ])
        .then(([cs, ls, rp]) => {
          if (!cs) {
            setError('Could not load inventory summary.');
            return;
          }
          setError('');
          setCatalogSummary(cs);
          setLowStock(Array.isArray(ls) ? ls : []);
          setRecentProducts(Array.isArray(rp?.items) ? rp.items : []);
        })
        .catch(err => {
          if (err instanceof Error && err.name === 'AbortError') return;
          setError('Could not load dashboard data.');
        });
      return;
    }

    Promise.all([
      apiFetch('/reports/summary', { signal }).then(r => readJsonSafe<DashboardSummary>(r)),
      apiFetch('/orders?limit=5&status=pending,received,confirmed', { signal }).then(r => readJsonSafe<{ items?: OrderRow[] }>(r)),
      apiFetch('/orders?limit=5&status=running', { signal }).then(r => readJsonSafe<{ items?: OrderRow[]; total?: number }>(r)),
      apiFetch('/orders?limit=5&status=completed', { signal }).then(r => readJsonSafe<{ items?: OrderRow[] }>(r)),
      apiFetch('/orders?limit=5&status=cancelled', { signal }).then(r => readJsonSafe<{ items?: OrderRow[] }>(r)),
      apiFetch('/reports/low-stock-products?limit=5', { signal }).then(r => readJsonSafe<LowStockProduct[]>(r)),
      apiFetch('/auth/customers?limit=5', { signal }).then(r => readJsonSafe<{ items?: CustomerRow[] }>(r)),
    ])
      .then(([s, no, ro, co, ca, ls, rc]) => {
        if (!s) {
          setError('Could not load dashboard summary.');
          return;
        }
        setError('');
        setSummary(s);
        setNewOrders(Array.isArray(no?.items) ? no.items : []);
        setRunningOrders(Array.isArray(ro?.items) ? ro.items : []);
        setRunningOrdersTotal(typeof ro?.total === 'number' ? ro.total : 0);
        setCompletedOrders(Array.isArray(co?.items) ? co.items : []);
        setCancelledOrders(Array.isArray(ca?.items) ? ca.items : []);
        setLowStock(Array.isArray(ls) ? ls : []);
        setRecentCustomers(Array.isArray(rc?.items) ? rc.items : []);
      })
      .catch(err => {
        if (err instanceof Error && err.name === 'AbortError') return;
        setError('Could not load dashboard data.');
      });
  }, []);

  useEffect(() => {
    const user = getStoredAdminUser();
    if (!user) return;
    const activeRole = user.role;
    const syncTimer = window.setTimeout(() => {
      setRole(activeRole);
      fetchDashboardData(activeRole);
    }, 0);

    const handleRefresh = () => fetchDashboardData(activeRole);
    window.addEventListener('admin:new_order', handleRefresh);
    window.addEventListener('admin:order_status_update', handleRefresh);

    return () => {
      window.clearTimeout(syncTimer);
      window.removeEventListener('admin:new_order', handleRefresh);
      window.removeEventListener('admin:order_status_update', handleRefresh);
      if (abortRef.current) abortRef.current.abort();
    };
  }, [fetchDashboardData]);

  if (error) {
    return (
      <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {error}
      </div>
    );
  }

  if (!role || (role === 'inventory_staff' ? !catalogSummary : !summary)) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full" />
      </div>
    );
  }

  if (role === 'inventory_staff' && catalogSummary) {
    const inventoryCards = [
      { label: 'Active Products', value: catalogSummary.products.total, icon: '🛍️', color: 'bg-pink-500', href: '/dashboard/products' },
      { label: 'Inactive / Draft', value: catalogSummary.products.inactive, icon: '📦', color: 'bg-slate-500', href: '/dashboard/products' },
      { label: 'Low Stock', value: catalogSummary.products.lowStock, icon: '📉', color: 'bg-amber-500', href: '/dashboard/inventory' },
      { label: 'Out of Stock', value: catalogSummary.products.outOfStock, icon: '⚠️', color: 'bg-red-500', href: '/dashboard/inventory' },
      { label: 'Categories', value: catalogSummary.categories, icon: '🗂️', color: 'bg-indigo-500', href: '/dashboard/categories' },
    ];

    return (
      <div className="space-y-8">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Inventory Dashboard</h1>
          <p className="text-gray-500 text-sm mt-1">Welcome back! Here&apos;s your catalog and stock overview.</p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {inventoryCards.map(c => (
            <Link key={c.label} href={c.href} className="bg-white rounded-xl shadow-sm p-4 flex items-center gap-3 hover:shadow-md transition-shadow">
              <div className={`${c.color} text-white w-10 h-10 rounded-xl flex items-center justify-center text-lg shrink-0`}>{c.icon}</div>
              <div className="min-w-0">
                <p className="text-xs text-gray-500 truncate">{c.label}</p>
                <p className="font-bold text-gray-800 text-lg leading-tight">{c.value}</p>
              </div>
            </Link>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl shadow-sm overflow-hidden border border-red-100 flex flex-col max-h-96">
            <div className="flex items-center justify-between px-5 py-4 border-b bg-red-50/30 shrink-0">
              <h2 className="font-bold text-gray-800 flex items-center gap-2">
                <span className="text-red-500 text-lg leading-none">⚠️</span> Low Stock
              </h2>
              <Link href="/dashboard/inventory" className="text-xs text-blue-600 hover:underline">Manage</Link>
            </div>
            <div className="divide-y overflow-y-auto flex-1">
              {lowStock.map(p => (
                <div key={p._id} className="flex items-center gap-3 px-5 py-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-800 truncate">{p.name}</p>
                    <p className="text-xs text-gray-500">Min required: {p.minStock || 0}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold text-red-600">{p.stock} left</p>
                  </div>
                </div>
              ))}
              {lowStock.length === 0 && (
                <div className="text-center py-8 text-gray-400 text-sm flex flex-col items-center">
                  <span className="text-emerald-500 text-2xl mb-1">✓</span>
                  All stocks are healthy
                </div>
              )}
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm overflow-hidden flex flex-col max-h-96">
            <div className="flex items-center justify-between px-5 py-4 border-b shrink-0">
              <h2 className="font-bold text-gray-800">Recent Products</h2>
              <Link href="/dashboard/products" className="text-xs text-blue-600 hover:underline">View all</Link>
            </div>
            <div className="divide-y overflow-y-auto flex-1">
              {recentProducts.map(p => (
                <div key={p._id} className="flex items-center justify-between px-5 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-800 truncate">{p.name}</p>
                    <p className="text-xs text-gray-500 font-mono">{p.sku}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold text-gray-800">{p.stock} in stock</p>
                    <span className="text-xs text-gray-500 capitalize">{p.status}</span>
                  </div>
                </div>
              ))}
              {recentProducts.length === 0 && <p className="text-center py-8 text-gray-400 text-sm">No products yet</p>}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const statCards = [
    { label: "Today's Orders", value: summary!.today.orders, icon: '📦', color: 'bg-blue-500', href: '/dashboard/orders' },
    { label: 'Month Orders', value: summary!.month.orders, icon: '📅', color: 'bg-violet-500', href: '/dashboard/orders' },
    { label: 'Month Revenue', value: `₹${summary!.month.sales.toLocaleString('en-IN')}`, icon: '📈', color: 'bg-orange-500', href: '/dashboard/reports' },
    { label: 'Active Orders', value: summary!.orders.active, icon: '🔄', color: 'bg-amber-500', href: '/dashboard/orders' },
    { label: 'Running Orders', value: runningOrdersTotal, icon: '🏃', color: 'bg-blue-500', href: '/dashboard/orders?status=running' },
    { label: 'Delivered', value: summary!.orders.delivered, icon: '✅', color: 'bg-teal-500', href: '/dashboard/orders' },
    { label: 'Cancelled', value: summary!.orders.cancelled, icon: '❌', color: 'bg-red-500', href: '/dashboard/orders' },
    { label: 'Total Customers', value: summary!.customers, icon: '👥', color: 'bg-indigo-500', href: '/dashboard/customers' },
    { label: 'Active Products', value: summary!.products.total, icon: '🛍️', color: 'bg-pink-500', href: '/dashboard/products' },
    { label: 'Out of Stock', value: summary!.products.outOfStock, icon: '⚠️', color: 'bg-red-400', href: '/dashboard/inventory' },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-gray-800">Dashboard</h1>
        <p className="text-gray-500 text-sm mt-1">Welcome back! Here&apos;s what&apos;s happening today.</p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {statCards.map(c => (
          <Link key={c.label} href={c.href}
            className="bg-white rounded-xl shadow-sm p-4 flex items-center gap-3 hover:shadow-md transition-shadow">
            <div className={`${c.color} text-white w-10 h-10 rounded-xl flex items-center justify-center text-lg shrink-0`}>{c.icon}</div>
            <div className="min-w-0">
              <p className="text-xs text-gray-500 truncate">{c.label}</p>
              <p className="font-bold text-gray-800 text-lg leading-tight">{c.value}</p>
            </div>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {/* New Orders */}
        <div className="bg-white rounded-xl shadow-sm overflow-hidden flex flex-col max-h-96">
          <div className="flex items-center justify-between px-5 py-4 border-b shrink-0">
            <h2 className="font-bold text-gray-800">New Orders</h2>
            <Link href="/dashboard/orders?status=pending,received,confirmed" className="text-xs text-blue-600 hover:underline">View all</Link>
          </div>
          <div className="divide-y overflow-y-auto flex-1">
            {newOrders.map(o => (
              <div key={o._id} className="flex items-center justify-between px-5 py-3">
                <div>
                  <p className="text-sm font-medium text-gray-800">#{o.orderNumber}</p>
                  <p className="text-xs text-gray-500">{o.customer?.email || o.customer?.name || 'Customer'}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-gray-800">₹{o.total?.toLocaleString('en-IN')}</p>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_COLOR[o.status] || 'bg-gray-100 text-gray-600'}`}>
                    {o.status?.replace(/_/g, ' ')}
                  </span>
                </div>
              </div>
            ))}
            {newOrders.length === 0 && <p className="text-center py-8 text-gray-400 text-sm">No new orders yet</p>}
          </div>
        </div>

        {/* Running Orders */}
        <div className="bg-white rounded-xl shadow-sm overflow-hidden flex flex-col max-h-96">
          <div className="flex items-center justify-between px-5 py-4 border-b shrink-0">
            <h2 className="font-bold text-gray-800">Running Orders</h2>
            <Link href="/dashboard/orders?status=running" className="text-xs text-blue-600 hover:underline">View all</Link>
          </div>
          <div className="divide-y overflow-y-auto flex-1">
            {runningOrders.map(o => (
              <div key={o._id} className="flex items-center justify-between px-5 py-3">
                <div>
                  <p className="text-sm font-medium text-gray-800">#{o.orderNumber}</p>
                  <p className="text-xs text-gray-500">{o.customer?.email || o.customer?.name || 'Customer'}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-gray-800">₹{o.total?.toLocaleString('en-IN')}</p>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_COLOR[o.status] || 'bg-gray-100 text-gray-600'}`}>
                    {o.status?.replace(/_/g, ' ')}
                  </span>
                </div>
              </div>
            ))}
            {runningOrders.length === 0 && <p className="text-center py-8 text-gray-400 text-sm">No running orders</p>}
          </div>
        </div>

        {/* Low Stock Alerts */}
        <div className="bg-white rounded-xl shadow-sm overflow-hidden border border-red-100 flex flex-col max-h-96">
          <div className="flex items-center justify-between px-5 py-4 border-b bg-red-50/30 shrink-0">
            <h2 className="font-bold text-gray-800 flex items-center gap-2">
              <span className="text-red-500 text-lg leading-none">⚠️</span> Low Stock
            </h2>
            <Link href="/dashboard/inventory" className="text-xs text-blue-600 hover:underline">Manage</Link>
          </div>
          <div className="divide-y overflow-y-auto flex-1">
            {lowStock.map(p => (
              <div key={p._id} className="flex items-center gap-3 px-5 py-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-800 truncate">{p.name}</p>
                  <p className="text-xs text-gray-500">Min required: {p.minStock || 0}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-bold text-red-600">{p.stock} left</p>
                </div>
              </div>
            ))}
            {lowStock.length === 0 && (
              <div className="text-center py-8 text-gray-400 text-sm flex flex-col items-center">
                <span className="text-emerald-500 text-2xl mb-1">✓</span>
                All stocks are healthy
              </div>
            )}
          </div>
        </div>

        {/* Completed Orders */}
        <div className="bg-white rounded-xl shadow-sm overflow-hidden flex flex-col max-h-96">
          <div className="flex items-center justify-between px-5 py-4 border-b shrink-0">
            <h2 className="font-bold text-gray-800">Completed Orders</h2>
            <Link href="/dashboard/orders?status=completed" className="text-xs text-blue-600 hover:underline">View all</Link>
          </div>
          <div className="divide-y overflow-y-auto flex-1">
            {completedOrders.map(o => (
              <div key={o._id} className="flex items-center justify-between px-5 py-3">
                <div>
                  <p className="text-sm font-medium text-gray-800">#{o.orderNumber}</p>
                  <p className="text-xs text-gray-500">{o.customer?.email || o.customer?.name || 'Customer'}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-gray-800">₹{o.total?.toLocaleString('en-IN')}</p>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_COLOR[o.status] || 'bg-gray-100 text-gray-600'}`}>
                    {o.status?.replace(/_/g, ' ')}
                  </span>
                </div>
              </div>
            ))}
            {completedOrders.length === 0 && <p className="text-center py-8 text-gray-400 text-sm">No completed orders yet</p>}
          </div>
        </div>

        {/* Cancelled Orders */}
        <div className="bg-white rounded-xl shadow-sm overflow-hidden flex flex-col max-h-96">
          <div className="flex items-center justify-between px-5 py-4 border-b bg-red-50/50 shrink-0">
            <h2 className="font-bold text-gray-800">Cancelled Orders</h2>
            <Link href="/dashboard/orders?status=cancelled" className="text-xs text-blue-600 hover:underline">View all</Link>
          </div>
          <div className="divide-y overflow-y-auto flex-1">
            {cancelledOrders.map(o => (
              <div key={o._id} className="flex items-center justify-between px-5 py-3">
                <div>
                  <p className="text-sm font-medium text-gray-800">#{o.orderNumber}</p>
                  <p className="text-xs text-gray-500">{o.customer?.email || o.customer?.name || 'Customer'}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-gray-800">₹{o.total?.toLocaleString('en-IN')}</p>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_COLOR[o.status] || 'bg-gray-100 text-gray-600'}`}>
                    {o.status?.replace(/_/g, ' ')}
                  </span>
                </div>
              </div>
            ))}
            {cancelledOrders.length === 0 && <p className="text-center py-8 text-gray-400 text-sm">No cancelled orders yet</p>}
          </div>
        </div>

        {/* Recent Customers */}
        <div className="bg-white rounded-xl shadow-sm overflow-hidden flex flex-col max-h-96">
          <div className="flex items-center justify-between px-5 py-4 border-b shrink-0">
            <h2 className="font-bold text-gray-800">Recent Customers</h2>
            <Link href="/dashboard/customers" className="text-xs text-blue-600 hover:underline">View all</Link>
          </div>
          <div className="divide-y overflow-y-auto flex-1">
            {recentCustomers.map(c => {
              const label = c.name || c.email || c.mobile || '?';
              return (
                <div key={c._id} className="flex items-center gap-3 px-5 py-3">
                  <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center font-bold text-sm shrink-0">
                    {label.charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-800 truncate">{c.name || 'Unknown'}</p>
                    <p className="text-xs text-gray-500">{c.email || c.mobile || '—'}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-[10px] font-bold text-gray-400">
                      {new Date(c.createdAt).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}
                    </span>
                  </div>
                </div>
              );
            })}
            {recentCustomers.length === 0 && <p className="text-center py-8 text-gray-400 text-sm">No customers yet</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

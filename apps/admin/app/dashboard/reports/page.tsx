'use client';
import { useEffect, useState } from 'react';
import { apiFetch } from '../../../lib/apiFetch';
import ReportPeriodSelector from '../../../components/ReportPeriodSelector';

interface ReportsSummary {
  today: { orders: number; sales: number };
  month: { orders: number; sales: number };
  orders: { active: number; pending: number; delivered: number; cancelled: number };
  customers: number;
  products: { total: number; outOfStock: number };
}

interface SalesReportRow {
  _id: string;
  revenue: number;
  orders: number;
}

interface TopSellingProduct {
  _id: string;
  name: string;
  totalQty: number;
  totalRevenue: number;
}

export default function ReportsPage() {
  const [summary, setSummary] = useState<ReportsSummary | null>(null);
  const [sales, setSales] = useState<SalesReportRow[]>([]);
  const [topProducts, setTopProducts] = useState<TopSellingProduct[]>([]);
  const [days, setDays] = useState(30);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void Promise.all([
      apiFetch('/reports/summary').then(async r => {
        if (!r.ok) throw new Error('Could not load reports summary.');
        return (await r.json()) as ReportsSummary;
      }),
      apiFetch('/reports/top-products?limit=10').then(async r => {
        if (!r.ok) throw new Error('Could not load top products.');
        return (await r.json()) as TopSellingProduct[];
      }),
    ])
      .then(([sumData, topData]) => {
        if (!active) return;
        setSummary(sumData);
        setTopProducts(Array.isArray(topData) ? topData : []);
        setError('');
      })
      .catch(err => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load reports.');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    void apiFetch(`/reports/sales?days=${days}`)
      .then(async r => {
        if (!r.ok) throw new Error('Could not load sales chart.');
        return (await r.json()) as SalesReportRow[];
      })
      .then(data => {
        if (active) setSales(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (active) setSales([]);
      });
    return () => {
      active = false;
    };
  }, [days]);

  if (error) {
    return (
      <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
        {error}
      </div>
    );
  }

  if (!summary) return <div className="flex items-center justify-center h-64 text-gray-400">Loading...</div>;

  const maxRevenue = Math.max(...sales.map(s => s.revenue), 1);

  const statCards = [
    { label: "Today's Orders", value: summary.today.orders, icon: '📦', color: 'bg-blue-500' },
    { label: 'Month Orders', value: summary.month.orders, icon: '📅', color: 'bg-purple-500' },
    { label: 'Month Revenue', value: `₹${summary.month.sales.toLocaleString('en-IN')}`, icon: '📈', color: 'bg-orange-500' },
    { label: 'Active Orders', value: summary.orders.active, icon: '⏳', color: 'bg-yellow-500' },
    { label: 'Delivered', value: summary.orders.delivered, icon: '✅', color: 'bg-teal-500' },
    { label: 'Cancelled', value: summary.orders.cancelled, icon: '❌', color: 'bg-red-500' },
    { label: 'Total Customers', value: summary.customers, icon: '👥', color: 'bg-indigo-500' },
    { label: 'Active Products', value: summary.products.total, icon: '🛍️', color: 'bg-pink-500' },
    { label: 'Out of Stock', value: summary.products.outOfStock, icon: '⚠️', color: 'bg-red-400' },
  ];

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold text-gray-800">Reports Overview</h1>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {statCards.map(c => (
          <div key={c.label} className="bg-white rounded-xl shadow-sm p-4 flex items-center gap-3">
            <div className={`${c.color} text-white w-9 h-9 rounded-lg flex items-center justify-center text-base shrink-0`}>{c.icon}</div>
            <div className="min-w-0">
              <p className="text-xs text-gray-500 truncate">{c.label}</p>
              <p className="font-bold text-gray-800">{c.value}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl shadow-sm p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-bold text-gray-800">Revenue Chart</h2>
          <ReportPeriodSelector value={days} onChange={setDays} />
        </div>
        {sales.length === 0 ? (
          <div className="h-44 flex items-center justify-center text-gray-400 text-sm">No sales data</div>
        ) : (
          <div className="flex items-end gap-1.5 h-52 overflow-x-auto pb-8 pt-6">
            {sales.map(s => {
              const heightPct = Math.max(Math.round((s.revenue / maxRevenue) * 100), 4);
              return (
                <div key={s._id} className="flex flex-col items-center justify-end gap-1 flex-1 min-w-[32px] h-full">
                  <div className="text-[10px] text-gray-500 font-medium whitespace-nowrap">₹{(s.revenue / 1000).toFixed(1)}k</div>
                  <div className="w-full flex-1 flex items-end">
                    <div
                      className="w-full bg-blue-500 rounded-t-sm hover:bg-blue-600 transition-colors cursor-default"
                      style={{ height: `${heightPct}%` }}
                      title={`${s._id}: ₹${s.revenue.toLocaleString('en-IN')} (${s.orders} orders)`}
                    />
                  </div>
                  <div className="text-[10px] text-gray-400 whitespace-nowrap pt-1">{s._id.slice(5)}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b">
          <h2 className="font-bold text-gray-800">Top Selling Products</h2>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-600">
            <tr>
              <th className="px-4 py-3 text-left">#</th>
              <th className="px-4 py-3 text-left">Product</th>
              <th className="px-4 py-3 text-right">Units Sold</th>
              <th className="px-4 py-3 text-right">Revenue</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {topProducts.map((p, i) => (
              <tr key={p._id} className="hover:bg-gray-50">
                <td className="px-4 py-3 text-gray-400 font-medium">{i + 1}</td>
                <td className="px-4 py-3 font-medium text-gray-800">{p.name}</td>
                <td className="px-4 py-3 text-right text-gray-600">{p.totalQty}</td>
                <td className="px-4 py-3 text-right font-bold text-green-600">₹{p.totalRevenue.toLocaleString('en-IN')}</td>
              </tr>
            ))}
            {topProducts.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-gray-400">
                  No data yet
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

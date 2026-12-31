'use client';
import { useEffect, useState, useCallback } from 'react';
import { showAlert, showConfirm } from '@ecom/shared/dialog';
import { apiFetch } from '../../../lib/apiFetch';

interface CouponItem {
  _id: string;
  code: string;
  type: 'flat' | 'percentage' | 'free_shipping';
  value: number;
  minOrderAmount: number;
  maxDiscount?: number;
  usageLimit?: number;
  usedCount: number;
  perCustomerLimit: number;
  expiresAt?: string;
  description?: string;
  isActive: boolean;
}

interface CouponFormState {
  code: string;
  type: 'flat' | 'percentage' | 'free_shipping';
  value: string;
  minOrderAmount: string;
  maxDiscount: string;
  usageLimit: string;
  perCustomerLimit: string;
  expiresAt: string;
  description: string;
  isActive: boolean;
}

const empty: CouponFormState = {
  code: '',
  type: 'flat',
  value: '',
  minOrderAmount: '0',
  maxDiscount: '',
  usageLimit: '',
  perCustomerLimit: '1',
  expiresAt: '',
  description: '',
  isActive: true,
};

function toLocalDateTimeInput(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

export default function CouponsPage() {
  const [coupons, setCoupons] = useState<CouponItem[]>([]);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState<CouponFormState>(empty);
  const [editing, setEditing] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/coupons');
      const data = (await res.json().catch(() => ({}))) as CouponItem[] | { error?: string };
      if (!res.ok) {
        throw new Error(!Array.isArray(data) && data.error ? data.error : 'Could not load coupons.');
      }
      setCoupons(Array.isArray(data) ? data : []);
      setLoadError('');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load coupons.');
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function save() {
    try {
      const url = editing ? `/coupons/${editing}` : '/coupons';
      const body = {
        code: form.code.trim().toUpperCase(),
        type: form.type,
        value: form.type === 'free_shipping' ? 0 : Number(form.value) || 0,
        minOrderAmount: Number(form.minOrderAmount) || 0,
        perCustomerLimit: Math.max(1, Number(form.perCustomerLimit) || 1),
        maxDiscount: form.maxDiscount ? Number(form.maxDiscount) : editing ? null : undefined,
        usageLimit: form.usageLimit ? Number(form.usageLimit) : editing ? null : undefined,
        expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : editing ? null : undefined,
        description: form.description,
        isActive: form.isActive,
      };
      const res = await apiFetch(url, {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const e = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        void showAlert(e.error || 'Could not save coupon', 'Could not save coupon');
        return;
      }
      setForm(empty);
      setEditing(null);
      setShowForm(false);
      await load();
    } catch {
      void showAlert('Could not save coupon', 'Could not save coupon');
    }
  }

  async function del(id: string) {
    if (!(await showConfirm('Delete coupon?', 'Delete coupon?'))) return;
    const res = await apiFetch(`/coupons/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      void showAlert(data.error || 'Could not delete coupon.', 'Delete failed');
      return;
    }
    await load();
  }

  async function toggle(c: CouponItem) {
    const res = await apiFetch(`/coupons/${c._id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive: !c.isActive }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      void showAlert(data.error || 'Could not update coupon status.', 'Update failed');
      return;
    }
    await load();
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-800">Coupons</h1>
        <button
          type="button"
          onClick={() => {
            setShowForm(true);
            setEditing(null);
            setForm(empty);
          }}
          className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-blue-700"
        >
          + Create Coupon
        </button>
      </div>

      {loadError && (
        <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {loadError}
        </div>
      )}

      {showForm && (
        <div className="bg-white rounded-xl shadow p-5 mb-6 grid grid-cols-2 gap-3 max-w-2xl">
          <h2 className="col-span-2 font-semibold text-gray-700">{editing ? 'Edit' : 'New'} Coupon</h2>
          <input
            placeholder="Code (e.g. SAVE20)"
            value={form.code}
            onChange={e => setForm(f => ({ ...f, code: e.target.value.toUpperCase() }))}
            className="border rounded-lg px-3 py-2 text-sm uppercase"
          />
          <select
            value={form.type}
            onChange={e => setForm(f => ({ ...f, type: e.target.value as CouponFormState['type'] }))}
            className="border rounded-lg px-3 py-2 text-sm"
          >
            <option value="flat">Flat (₹)</option>
            <option value="percentage">Percentage (%)</option>
            <option value="free_shipping">Free Shipping</option>
          </select>
          <input
            placeholder="Value"
            type="number"
            value={form.value}
            disabled={form.type === 'free_shipping'}
            onChange={e => setForm(f => ({ ...f, value: e.target.value }))}
            className="border rounded-lg px-3 py-2 text-sm disabled:bg-gray-50"
          />
          <input
            placeholder="Min Order Amount"
            type="number"
            value={form.minOrderAmount}
            onChange={e => setForm(f => ({ ...f, minOrderAmount: e.target.value }))}
            className="border rounded-lg px-3 py-2 text-sm"
          />
          <input
            placeholder="Max Discount (optional)"
            type="number"
            value={form.maxDiscount}
            onChange={e => setForm(f => ({ ...f, maxDiscount: e.target.value }))}
            className="border rounded-lg px-3 py-2 text-sm"
          />
          <input
            placeholder="Usage Limit (optional)"
            type="number"
            value={form.usageLimit}
            onChange={e => setForm(f => ({ ...f, usageLimit: e.target.value }))}
            className="border rounded-lg px-3 py-2 text-sm"
          />
          <input
            placeholder="Per Customer Limit"
            type="number"
            value={form.perCustomerLimit}
            onChange={e => setForm(f => ({ ...f, perCustomerLimit: e.target.value }))}
            className="border rounded-lg px-3 py-2 text-sm"
          />
          <input
            type="datetime-local"
            value={form.expiresAt}
            onChange={e => setForm(f => ({ ...f, expiresAt: e.target.value }))}
            className="border rounded-lg px-3 py-2 text-sm"
          />
          <input
            placeholder="Description"
            value={form.description}
            onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
            className="col-span-2 border rounded-lg px-3 py-2 text-sm"
          />
          <div className="col-span-2 flex gap-2">
            <button type="button" onClick={() => void save()} className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-blue-700">
              Save
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="border px-4 py-2 rounded-lg text-sm">
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl shadow overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-600">
            <tr>
              <th className="px-4 py-3 text-left">Code</th>
              <th className="px-4 py-3 text-left">Type</th>
              <th className="px-4 py-3 text-left">Value</th>
              <th className="px-4 py-3 text-left">Min Order</th>
              <th className="px-4 py-3 text-left">Used</th>
              <th className="px-4 py-3 text-left">Expires</th>
              <th className="px-4 py-3 text-left">Status</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {coupons.map(c => (
              <tr key={c._id} className="hover:bg-gray-50">
                <td className="px-4 py-3 font-mono font-bold text-blue-600">{c.code}</td>
                <td className="px-4 py-3 capitalize">{c.type.replace('_', ' ')}</td>
                <td className="px-4 py-3">{c.type === 'percentage' ? `${c.value}%` : c.type === 'free_shipping' ? 'Free' : `₹${c.value}`}</td>
                <td className="px-4 py-3">₹{c.minOrderAmount}</td>
                <td className="px-4 py-3 text-gray-500">{c.usedCount}{c.usageLimit ? `/${c.usageLimit}` : ''}</td>
                <td className="px-4 py-3 text-gray-500 text-xs">{c.expiresAt ? new Date(c.expiresAt).toLocaleDateString('en-IN') : '—'}</td>
                <td className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => void toggle(c)}
                    className={`px-2 py-0.5 rounded-full text-xs ${c.isActive ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}
                  >
                    {c.isActive ? 'Active' : 'Inactive'}
                  </button>
                </td>
                <td className="px-4 py-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setForm({
                        code: c.code,
                        type: c.type,
                        value: String(c.value ?? ''),
                        minOrderAmount: String(c.minOrderAmount ?? 0),
                        maxDiscount: c.maxDiscount ? String(c.maxDiscount) : '',
                        usageLimit: c.usageLimit ? String(c.usageLimit) : '',
                        perCustomerLimit: String(c.perCustomerLimit ?? 1),
                        expiresAt: toLocalDateTimeInput(c.expiresAt),
                        description: c.description || '',
                        isActive: c.isActive,
                      });
                      setEditing(c._id);
                      setShowForm(true);
                    }}
                    className="text-blue-600 hover:underline text-xs"
                  >
                    Edit
                  </button>
                  <button type="button" onClick={() => void del(c._id)} className="text-red-500 hover:underline text-xs">
                    Delete
                  </button>
                </td>
              </tr>
            ))}
            {coupons.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-gray-400">
                  No coupons yet
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

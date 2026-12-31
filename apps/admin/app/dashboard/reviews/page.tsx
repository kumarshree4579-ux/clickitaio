'use client';
import { useEffect, useState, useCallback } from 'react';
import { showAlert, showConfirm } from '@ecom/shared/dialog';
import { apiFetch } from '../../../lib/apiFetch';

interface ReviewItem {
  _id: string;
  rating: number;
  title?: string;
  body: string;
  status: 'pending' | 'approved' | 'rejected';
  isVerifiedPurchase?: boolean;
  customer?: { name?: string; email?: string };
  product?: { name?: string };
  createdAt: string;
}

const STARS = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);

export default function ReviewsPage() {
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState('pending');
  const [loadError, setLoadError] = useState('');
  const limit = 20;

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (filter !== 'all') params.set('status', filter);
      const res = await apiFetch(`/reviews/admin?${params}`);
      const data = (await res.json().catch(() => ({}))) as {
        items?: ReviewItem[];
        total?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Could not load reviews.');
      setReviews(Array.isArray(data.items) ? data.items : []);
      setTotal(typeof data.total === 'number' ? data.total : 0);
      setLoadError('');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load reviews.');
    }
  }, [filter, page]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function updateStatus(id: string, status: 'approved' | 'rejected') {
    const res = await apiFetch(`/reviews/${id}/status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      void showAlert(data.error || 'Could not update review status.', 'Update failed');
      return;
    }
    await load();
  }

  async function del(id: string) {
    if (!(await showConfirm('Delete review?', 'Delete review?'))) return;
    const res = await apiFetch(`/reviews/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      void showAlert(data.error || 'Could not delete review.', 'Delete failed');
      return;
    }
    await load();
  }

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div>
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Reviews</h1>
          <p className="text-xs text-gray-500 mt-0.5">{total} matching review{total === 1 ? '' : 's'}</p>
        </div>
        <div className="flex gap-2">
          {['all', 'pending', 'approved', 'rejected'].map(f => (
            <button
              key={f}
              type="button"
              onClick={() => {
                setFilter(f);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium capitalize ${filter === f ? 'bg-blue-600 text-white' : 'border hover:bg-gray-50'}`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {loadError && (
        <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {loadError}
        </div>
      )}

      <div className="space-y-3">
        {reviews.map(r => (
          <div key={r._id} className="bg-white rounded-xl shadow-sm p-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <span className="text-yellow-400 text-sm">{STARS(r.rating)}</span>
                  <span className="text-sm font-medium text-gray-800">{r.title || 'Review'}</span>
                  {r.isVerifiedPurchase && <span className="px-2 py-0.5 bg-green-100 text-green-700 text-xs rounded-full">✓ Verified</span>}
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs ${
                      r.status === 'approved' ? 'bg-green-100 text-green-700' : r.status === 'rejected' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'
                    }`}
                  >
                    {r.status}
                  </span>
                </div>
                <p className="text-sm text-gray-600 mb-2">{r.body}</p>
                <p className="text-xs text-gray-400">
                  By {r.customer?.name || r.customer?.email} · {r.product?.name} · {new Date(r.createdAt).toLocaleDateString('en-IN')}
                </p>
              </div>
              <div className="flex gap-2 shrink-0">
                {r.status !== 'approved' && (
                  <button type="button" onClick={() => void updateStatus(r._id, 'approved')} className="text-xs bg-green-100 text-green-700 px-3 py-1.5 rounded-lg hover:bg-green-200">
                    Approve
                  </button>
                )}
                {r.status !== 'rejected' && (
                  <button type="button" onClick={() => void updateStatus(r._id, 'rejected')} className="text-xs bg-red-100 text-red-600 px-3 py-1.5 rounded-lg hover:bg-red-200">
                    Reject
                  </button>
                )}
                <button type="button" onClick={() => void del(r._id)} className="text-xs text-gray-400 hover:text-red-500 px-2">
                  Delete
                </button>
              </div>
            </div>
          </div>
        ))}
        {reviews.length === 0 && <div className="text-center py-12 text-gray-400">No {filter === 'all' ? '' : filter} reviews</div>}
      </div>

      {total > limit && (
        <div className="mt-6 flex items-center justify-between text-sm text-gray-600">
          <span>
            Page {page} of {totalPages}
          </span>
          <div className="flex gap-2">
            <button type="button" disabled={page === 1} onClick={() => setPage(p => Math.max(1, p - 1))} className="px-3 py-1.5 border rounded-lg disabled:opacity-40">
              Prev
            </button>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))} className="px-3 py-1.5 border rounded-lg disabled:opacity-40">
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

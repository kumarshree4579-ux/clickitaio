'use client';
import { useState } from 'react';
import { apiFetch } from '../../../lib/apiFetch';

interface BroadcastResult {
  sent: number;
  failed: number;
}

interface BroadcastResponse {
  message?: string;
  error?: string;
  webPush?: BroadcastResult;
  expo?: BroadcastResult;
}

export default function NotificationsPage() {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<BroadcastResponse | null>(null);
  const [error, setError] = useState('');

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) return;
    setLoading(true);
    setResult(null);
    setError('');
    try {
      const res = await apiFetch('/notifications/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: title.trim(), message: message.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as BroadcastResponse;
      if (res.ok) {
        setResult(data);
        setTitle('');
        setMessage('');
      } else {
        setError(data.error || 'Failed to send notification.');
      }
    } catch {
      setError('Network error. Check your connection.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto py-8 px-4">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Push Notifications</h1>
        <p className="text-sm text-gray-500 mt-1.5">
          Broadcast a message to your <strong className="text-gray-700">customers</strong> — reaches their Android/iOS app, opted-in browsers, and active web sessions.
        </p>
      </div>

      <div className="mb-6 grid grid-cols-3 gap-3">
        {[
          { icon: '📱', label: 'Customer App', desc: 'Android & iOS APK' },
          { icon: '🌐', label: 'Web Browser', desc: 'Opted-in customers' },
          { icon: '💻', label: 'Active Sessions', desc: 'Open storefront tabs' },
        ].map(ch => (
          <div key={ch.label} className="bg-white border border-gray-100 rounded-xl p-3 text-center shadow-sm">
            <div className="text-2xl mb-1">{ch.icon}</div>
            <p className="text-xs font-bold text-gray-800">{ch.label}</p>
            <p className="text-[11px] text-gray-400 mt-0.5">{ch.desc}</p>
          </div>
        ))}
      </div>

      {result && (
        <div className="mb-6 bg-emerald-50 border border-emerald-100 rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-emerald-700 font-bold">
            <span>✅</span> Notification sent!
          </div>
          <div className="grid grid-cols-2 gap-2 mt-2">
            <div className="bg-white rounded-lg px-3 py-2 border border-emerald-100 text-xs">
              <p className="text-gray-500">App (Expo)</p>
              <p className="font-bold text-gray-800 mt-0.5">{result.expo?.sent ?? 0} sent · {result.expo?.failed ?? 0} failed</p>
            </div>
            <div className="bg-white rounded-lg px-3 py-2 border border-emerald-100 text-xs">
              <p className="text-gray-500">Web Push</p>
              <p className="font-bold text-gray-800 mt-0.5">{result.webPush?.sent ?? 0} sent · {result.webPush?.failed ?? 0} failed</p>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="mb-6 bg-red-50 text-red-700 p-4 rounded-xl border border-red-100 flex items-center gap-3 text-sm font-medium">
          <span>❌</span> {error}
        </div>
      )}

      <form onSubmit={e => void handleBroadcast(e)} className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 space-y-5">
        <div>
          <label className="block text-sm font-bold text-gray-700 mb-1.5">Notification Title</label>
          <input
            type="text"
            required
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="e.g. FLASH SALE: 50% OFF!"
            maxLength={150}
            className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:ring-2 focus:ring-indigo-500 outline-none text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-bold text-gray-700 mb-1.5">Message</label>
          <textarea
            required
            value={message}
            onChange={e => setMessage(e.target.value)}
            placeholder="e.g. Use code FLASH50 at checkout for the next 2 hours."
            rows={4}
            maxLength={1000}
            className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:ring-2 focus:ring-indigo-500 outline-none resize-none text-sm"
          />
          <p className="text-[11px] text-gray-400 mt-1 text-right">{message.length}/1000</p>
        </div>
        <button
          type="submit"
          disabled={loading || !title.trim() || !message.trim()}
          className="w-full bg-indigo-600 text-white font-bold py-3.5 rounded-xl hover:bg-indigo-700 disabled:opacity-50 transition-colors flex items-center justify-center gap-2 text-sm"
        >
          {loading ? (
            <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Sending...</>
          ) : (
            <><span>🚀</span> Send to All Customers</>
          )}
        </button>
      </form>
    </div>
  );
}

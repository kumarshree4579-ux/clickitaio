/* eslint-disable @next/next/no-img-element */
'use client';
import { useEffect, useState, useRef, useCallback } from 'react';
import { showAlert, showConfirm } from '@ecom/shared/dialog';
import { apiFetch } from '../../../lib/apiFetch';
import { processImage } from '../../../lib/imageProcessor';

interface BannerItem {
  _id: string;
  title: string;
  image: string;
  link?: string;
  type: string;
  sortOrder: number;
  isActive: boolean;
}

interface BannerFormState {
  title: string;
  image: string;
  link: string;
  type: string;
  sortOrder: string;
  isActive: boolean;
}

const TYPES = ['slider', 'offer', 'category', 'popup', 'mobile'];
const empty: BannerFormState = { title: '', image: '', link: '', type: 'slider', sortOrder: '0', isActive: true };

export default function BannersPage() {
  const [banners, setBanners] = useState<BannerItem[]>([]);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState<BannerFormState>(empty);
  const [editing, setEditing] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/banners/admin');
      const data = (await res.json().catch(() => ({}))) as BannerItem[] | { error?: string };
      if (!res.ok) {
        throw new Error(!Array.isArray(data) && data.error ? data.error : 'Could not load banners.');
      }
      setBanners(Array.isArray(data) ? data : []);
      setLoadError('');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load banners.');
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function uploadImage(file: File) {
    setUploading(true);
    setUploadError('');
    try {
      const processed = await processImage(file);
      if (!processed) throw new Error('This image could not be processed. Please choose another image.');

      const fd = new FormData();
      const webpName = `${file.name.replace(/\.[^.]+$/, '') || 'banner'}.webp`;
      fd.append('file', processed.blob, webpName);
      const res = await apiFetch('/uploads?folder=banners', {
        method: 'POST',
        body: fd,
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'Banner image upload failed.');
      if (!data.url) throw new Error('The image upload did not return a URL.');
      setForm(f => ({ ...f, image: data.url! }));
    } catch (error) {
      console.error('Banner image upload failed:', error);
      setUploadError(error instanceof Error ? error.message : 'Banner image upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  }

  async function save() {
    try {
      const url = editing ? `/banners/${editing}` : '/banners';
      const res = await apiFetch(url, {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, sortOrder: Number(form.sortOrder) || 0 }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        void showAlert(data.error || 'Could not save banner.', 'Could not save banner');
        return;
      }
      setForm(empty);
      setEditing(null);
      setShowForm(false);
      await load();
    } catch {
      void showAlert('Could not save banner.', 'Could not save banner');
    }
  }

  async function del(id: string) {
    if (!(await showConfirm('Delete banner?', 'Delete banner?'))) return;
    const res = await apiFetch(`/banners/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      void showAlert(data.error || 'Could not delete banner.', 'Delete failed');
      return;
    }
    await load();
  }

  async function toggle(b: BannerItem) {
    const res = await apiFetch(`/banners/${b._id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive: !b.isActive }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      void showAlert(data.error || 'Could not update banner.', 'Update failed');
      return;
    }
    await load();
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-800">Banners</h1>
        <button
          type="button"
          onClick={() => {
            setShowForm(true);
            setEditing(null);
            setForm(empty);
            setUploadError('');
          }}
          className="bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-indigo-700"
        >
          + Add Banner
        </button>
      </div>

      {loadError && (
        <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {loadError}
        </div>
      )}

      {showForm && (
        <div className="bg-white rounded-xl shadow p-5 mb-6 space-y-3 max-w-lg">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-gray-700">{editing ? 'Edit' : 'New'} Banner</h2>
            <button type="button" onClick={() => setShowForm(false)} className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
          </div>
          <input
            placeholder="Title"
            value={form.title}
            onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
            className="w-full border rounded-lg px-3 py-2 text-sm"
          />

          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Banner Image</label>
            <p className="text-[11px] text-gray-400 mb-2 flex items-center gap-1.5">
              <svg className="w-3.5 h-3.5 shrink-0 text-indigo-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              Recommended: 16:9 ratio, 1600&times;900px. Uploads are resized and compressed to WebP.
            </p>
            {uploadError && <p role="alert" className="mb-2 text-xs text-red-600">{uploadError}</p>}
            {form.image && (
              <div className="relative mb-2">
                <img src={form.image} alt="preview" className="w-full h-36 object-cover rounded-lg" onError={e => (e.currentTarget.style.display = 'none')} />
                <button
                  type="button"
                  onClick={() => setForm(f => ({ ...f, image: '' }))}
                  className="absolute top-1 right-1 bg-black/60 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs hover:bg-black"
                >
                  ×
                </button>
              </div>
            )}
            <div className="flex gap-2">
              <input
                placeholder="Image URL"
                value={form.image}
                onChange={e => setForm(f => ({ ...f, image: e.target.value }))}
                className="flex-1 border rounded-lg px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                className="border rounded-lg px-3 py-2 text-sm text-indigo-600 hover:bg-indigo-50 disabled:opacity-50 whitespace-nowrap"
              >
                {uploading ? 'Processing...' : '📁 Upload'}
              </button>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={e => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void uploadImage(file);
              }}
            />
          </div>

          <input
            placeholder="Link URL (optional)"
            value={form.link}
            onChange={e => setForm(f => ({ ...f, link: e.target.value }))}
            className="w-full border rounded-lg px-3 py-2 text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <select value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))} className="border rounded-lg px-3 py-2 text-sm">
              {TYPES.map(t => (
                <option key={t} value={t}>
                  {t.charAt(0).toUpperCase() + t.slice(1)}
                </option>
              ))}
            </select>
            <input
              placeholder="Sort Order"
              type="number"
              value={form.sortOrder}
              onChange={e => setForm(f => ({ ...f, sortOrder: e.target.value }))}
              className="border rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => void save()} className="bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-indigo-700">
              Save
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="border px-4 py-2 rounded-lg text-sm">
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {banners.map(b => (
          <div key={b._id} className="bg-white rounded-xl shadow-sm overflow-hidden">
            <div className="aspect-video bg-gray-100 relative">
              {b.image ? (
                <img src={b.image} alt={b.title} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-gray-300 text-3xl">🖼️</div>
              )}
              <span className="absolute top-2 left-2 bg-black/60 text-white text-xs px-2 py-0.5 rounded-full capitalize">{b.type}</span>
            </div>
            <div className="p-3">
              <p className="font-medium text-gray-800 text-sm">{b.title}</p>
              {b.link && <p className="text-xs text-gray-400 truncate">{b.link}</p>}
              <div className="flex items-center justify-between mt-2">
                <button
                  type="button"
                  onClick={() => void toggle(b)}
                  className={`px-2 py-0.5 rounded-full text-xs ${b.isActive ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}
                >
                  {b.isActive ? 'Active' : 'Inactive'}
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setForm({
                        title: b.title || '',
                        image: b.image || '',
                        link: b.link || '',
                        type: b.type || 'slider',
                        sortOrder: String(b.sortOrder ?? 0),
                        isActive: b.isActive,
                      });
                      setEditing(b._id);
                      setShowForm(true);
                      setUploadError('');
                    }}
                    className="text-indigo-600 hover:underline text-xs"
                  >
                    Edit
                  </button>
                  <button type="button" onClick={() => void del(b._id)} className="text-red-500 hover:underline text-xs">
                    Delete
                  </button>
                </div>
              </div>
            </div>
          </div>
        ))}
        {banners.length === 0 && <div className="col-span-3 text-center py-12 text-gray-400">No banners yet</div>}
      </div>
    </div>
  );
}

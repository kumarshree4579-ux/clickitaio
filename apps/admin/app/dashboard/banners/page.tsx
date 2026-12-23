'use client';
import { useEffect, useState, useRef } from 'react';
import { showAlert, showConfirm } from '@ecom/shared/dialog';
import { processImage } from '../../../lib/imageProcessor';
import API from '../../../lib/api';
const token = () => localStorage.getItem('token');
const TYPES = ['slider', 'offer', 'category', 'popup', 'mobile'];
const empty = { title: '', image: '', link: '', type: 'slider', sortOrder: '0', isActive: true };

export default function BannersPage() {
  const [banners, setBanners] = useState<any[]>([]);
  const [form, setForm] = useState<any>(empty);
  const [editing, setEditing] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  async function load() {
    const data = await fetch(`${API}/banners/admin`, { headers: { Authorization: `Bearer ${token()}` } }).then(r => r.json());
    setBanners(Array.isArray(data) ? data : []);
  }

  useEffect(() => { load(); }, []);

  async function uploadImage(file: File) {
    setUploading(true);
    setUploadError('');
    try {
      const processed = await processImage(file);
      if (!processed) throw new Error('This image could not be processed. Please choose another image.');

      const fd = new FormData();
      const webpName = `${file.name.replace(/\.[^.]+$/, '') || 'banner'}.webp`;
      fd.append('file', processed.blob, webpName);
      const res = await fetch(`${API}/uploads?folder=banners`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token()}` },
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Banner image upload failed.');
      if (!data.url) throw new Error('The image upload did not return a URL.');
      setForm((f: any) => ({ ...f, image: data.url }));
    } catch (error) {
      console.error('Banner image upload failed:', error);
      setUploadError(error instanceof Error ? error.message : 'Banner image upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  }

  async function save() {
    const url = editing ? `${API}/banners/${editing}` : `${API}/banners`;
    const res = await fetch(url, {
      method: editing ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
      body: JSON.stringify({ ...form, sortOrder: Number(form.sortOrder) }),
    });
    if (!res.ok) { const e = await res.json(); void showAlert(e.error, 'Could not save banner'); return; }
    setForm(empty); setEditing(null); setShowForm(false); load();
  }

  async function del(id: string) {
    if (!await showConfirm('Delete banner?', 'Delete banner?')) return;
    await fetch(`${API}/banners/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token()}` } });
    load();
  }

  async function toggle(b: any) {
    await fetch(`${API}/banners/${b._id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
      body: JSON.stringify({ isActive: !b.isActive }),
    });
    load();
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-800">Banners</h1>
        <button onClick={() => { setShowForm(true); setEditing(null); setForm(empty); }}
          className="bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-indigo-700">+ Add Banner</button>
      </div>

      {showForm && (
        <div className="bg-white rounded-xl shadow p-5 mb-6 space-y-3 max-w-lg">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-gray-700">{editing ? 'Edit' : 'New'} Banner</h2>
            <button onClick={() => setShowForm(false)} className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
          </div>
          <input placeholder="Title" value={form.title} onChange={e => setForm((f: any) => ({ ...f, title: e.target.value }))}
            className="w-full border rounded-lg px-3 py-2 text-sm" />

          {/* Image upload */}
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
                <button onClick={() => setForm((f: any) => ({ ...f, image: '' }))}
                  className="absolute top-1 right-1 bg-black/60 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs hover:bg-black">×</button>
              </div>
            )}
            <div className="flex gap-2">
              <input placeholder="Image URL" value={form.image} onChange={e => setForm((f: any) => ({ ...f, image: e.target.value }))}
                className="flex-1 border rounded-lg px-3 py-2 text-sm" />
              <button onClick={() => fileRef.current?.click()} disabled={uploading}
                className="border rounded-lg px-3 py-2 text-sm text-indigo-600 hover:bg-indigo-50 disabled:opacity-50 whitespace-nowrap">
                {uploading ? 'Processing...' : '📁 Upload'}
              </button>
            </div>
            <input ref={fileRef} type="file" accept="image/*" className="hidden"
              onChange={e => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void uploadImage(file);
              }} />
          </div>

          <input placeholder="Link URL (optional)" value={form.link} onChange={e => setForm((f: any) => ({ ...f, link: e.target.value }))}
            className="w-full border rounded-lg px-3 py-2 text-sm" />
          <div className="grid grid-cols-2 gap-3">
            <select value={form.type} onChange={e => setForm((f: any) => ({ ...f, type: e.target.value }))}
              className="border rounded-lg px-3 py-2 text-sm">
              {TYPES.map(t => <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}
            </select>
            <input placeholder="Sort Order" type="number" value={form.sortOrder}
              onChange={e => setForm((f: any) => ({ ...f, sortOrder: e.target.value }))}
              className="border rounded-lg px-3 py-2 text-sm" />
          </div>
          <div className="flex gap-2">
            <button onClick={save} className="bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-indigo-700">Save</button>
            <button onClick={() => setShowForm(false)} className="border px-4 py-2 rounded-lg text-sm">Cancel</button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {banners.map(b => (
          <div key={b._id} className="bg-white rounded-xl shadow-sm overflow-hidden">
            <div className="aspect-video bg-gray-100 relative">
              {b.image
                ? <img src={b.image} alt={b.title} className="w-full h-full object-cover" />
                : <div className="w-full h-full flex items-center justify-center text-gray-300 text-3xl">🖼️</div>}
              <span className="absolute top-2 left-2 bg-black/60 text-white text-xs px-2 py-0.5 rounded-full capitalize">{b.type}</span>
            </div>
            <div className="p-3">
              <p className="font-medium text-gray-800 text-sm">{b.title}</p>
              {b.link && <p className="text-xs text-gray-400 truncate">{b.link}</p>}
              <div className="flex items-center justify-between mt-2">
                <button onClick={() => toggle(b)}
                  className={`px-2 py-0.5 rounded-full text-xs ${b.isActive ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                  {b.isActive ? 'Active' : 'Inactive'}
                </button>
                <div className="flex gap-2">
                  <button onClick={() => { setForm({ ...b, sortOrder: String(b.sortOrder) }); setEditing(b._id); setShowForm(true); }}
                    className="text-indigo-600 hover:underline text-xs">Edit</button>
                  <button onClick={() => del(b._id)} className="text-red-500 hover:underline text-xs">Delete</button>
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


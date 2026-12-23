'use client';
import { useEffect, useState } from 'react';
import { showConfirm } from '@ecom/shared/dialog';

import API from '../../../lib/api';
const token = () => localStorage.getItem('token');

interface Brand { _id: string; name: string; slug: string; website?: string; isActive: boolean; }

export default function BrandsPage() {
  const [brands, setBrands] = useState<Brand[]>([]);
  const [form, setForm] = useState({ name: '', slug: '', website: '', description: '' });
  const [editing, setEditing] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  async function load() {
    const data = await fetch(`${API}/brands`).then(r => r.json());
    setBrands(data);
  }

  useEffect(() => { load(); }, []);

  function autoSlug(name: string) {
    return name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
  }

  async function save() {
    const url = editing ? `${API}/brands/${editing}` : `${API}/brands`;
    await fetch(url, {
      method: editing ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
      body: JSON.stringify(form),
    });
    setForm({ name: '', slug: '', website: '', description: '' });
    setEditing(null);
    setShowForm(false);
    load();
  }

  async function del(id: string) {
    if (!await showConfirm('Delete this brand?', 'Delete brand?')) return;
    await fetch(`${API}/brands/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token()}` } });
    load();
  }

  return (
    <div className="max-w-6xl mx-auto pb-10 relative">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-8 gap-4">
        <h1 className="text-2xl font-bold text-gray-900">Brands</h1>
        <div className="flex items-center gap-3">
          <button onClick={() => { setShowForm(true); setEditing(null); setForm({ name: '', slug: '', website: '', description: '' }); }}
            className="bg-indigo-600 text-white px-5 py-2 rounded-xl text-sm font-bold hover:bg-indigo-700 shadow-md shadow-indigo-200 transition-all">
            + Add Brand
          </button>
        </div>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-gray-900/40 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl p-8 w-full max-w-lg overflow-y-auto max-h-[90vh] border border-gray-100">
            <h2 className="text-xl font-extrabold text-gray-900 mb-6">{editing ? 'Edit' : 'New'} Brand</h2>
            
            <div className="space-y-5">
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1.5">Name</label>
                <input placeholder="e.g. Nike" value={form.name}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value, slug: editing ? f.slug : autoSlug(e.target.value) }))}
                  className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm font-medium focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all" />
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1.5">Slug</label>
                <input placeholder="nike" value={form.slug}
                  onChange={e => setForm(f => ({ ...f, slug: e.target.value }))}
                  className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm font-medium focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all font-mono" />
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1.5">Website</label>
                <input placeholder="https://nike.com" value={form.website}
                  onChange={e => setForm(f => ({ ...f, website: e.target.value }))}
                  className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm font-medium focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all" />
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1.5">Description (optional)</label>
                <textarea placeholder="Brand description..." value={form.description}
                  onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                  className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm font-medium focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all resize-none h-24" />
              </div>
            </div>

            <div className="flex gap-3 mt-8">
              <button onClick={save} className="flex-1 bg-indigo-600 text-white px-4 py-3 rounded-xl text-sm font-bold hover:bg-indigo-700 shadow-md shadow-indigo-200 transition-all">
                Save Brand
              </button>
              <button onClick={() => setShowForm(false)} className="flex-1 bg-white border border-gray-200 px-4 py-3 rounded-xl text-sm font-bold text-gray-700 hover:bg-gray-50 shadow-sm transition-all">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="bg-white rounded-3xl shadow-xl border border-gray-100 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-100 text-gray-500">
            <tr>
              <th className="px-6 py-4 text-left font-bold text-xs uppercase tracking-wider">Name</th>
              <th className="px-6 py-4 text-left font-bold text-xs uppercase tracking-wider">Slug</th>
              <th className="px-6 py-4 text-left font-bold text-xs uppercase tracking-wider">Website</th>
              <th className="px-6 py-4 text-left font-bold text-xs uppercase tracking-wider">Status</th>
              <th className="px-6 py-4 text-right font-bold text-xs uppercase tracking-wider">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {brands.map(b => (
              <tr key={b._id} className="hover:bg-gray-50/50 bg-white transition-colors">
                <td className="px-6 py-4 font-bold text-gray-900 text-sm">{b.name}</td>
                <td className="px-6 py-4 text-xs text-gray-500 font-mono">{b.slug}</td>
                <td className="px-6 py-4 text-sm text-gray-500">{b.website || '—'}</td>
                <td className="px-6 py-4">
                  <span className={`px-2.5 py-1 rounded-full text-xs font-bold shadow-sm ${b.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                    {b.isActive ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td className="px-6 py-4 text-right">
                  <div className="flex items-center justify-end gap-4">
                    <button onClick={() => { setForm({ name: b.name, slug: b.slug, website: b.website || '', description: '' }); setEditing(b._id); setShowForm(true); }}
                      className="text-indigo-600 hover:text-indigo-900 text-sm font-bold transition-colors">Edit</button>
                    <button onClick={() => del(b._id)} className="text-red-500 hover:text-red-700 text-sm font-bold transition-colors">Delete</button>
                  </div>
                </td>
              </tr>
            ))}
            {brands.length === 0 && (
              <tr>
                <td colSpan={5} className="px-6 py-16 text-center">
                  <div className="flex flex-col items-center justify-center">
                    <svg className="w-12 h-12 text-gray-300 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 002-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>
                    <span className="text-gray-500 font-medium">No brands found.</span>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}


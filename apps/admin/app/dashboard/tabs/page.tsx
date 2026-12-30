'use client';

import { useEffect, useState, useCallback } from 'react';
import { apiFetch } from '../../../lib/apiFetch';
import { showAlert } from '@ecom/shared/dialog';

interface Tab {
  label: string;
  categorySlugs: string[];
  categorySlug?: string;
  isActive: boolean;
}

interface Category {
  _id: string;
  name: string;
  slug: string;
  parent?: string | { _id: string } | null;
}

const inp = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300';

function getCategoryParentId(cat: Category): string | null {
  if (!cat.parent) return null;
  return typeof cat.parent === 'string' ? cat.parent : (cat.parent as any)._id || null;
}

export default function TabsPage() {
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      apiFetch('/settings').then(r => r.json()),
      apiFetch('/categories').then(r => r.json()),
    ]).then(([settings, cats]) => {
      setTabs(
        (settings.topbarTabs || []).map((t: any) => ({
          label: t.label || '',
          categorySlugs: t.categorySlugs || (t.categorySlug ? [t.categorySlug] : []),
          isActive: t.isActive !== false,
        }))
      );
      setCategories(Array.isArray(cats) ? cats : []);
    }).catch(() => {
      void showAlert('Could not load tabs settings.', 'Load failed');
    }).finally(() => setLoading(false));
  }, []);

  function getDescendantSlugs(categoryId: string): string[] {
    const found: string[] = [];
    const visited = new Set([categoryId]);
    const pending = [categoryId];
    while (pending.length) {
      const parentId = pending.pop()!;
      categories.forEach(cat => {
        if (getCategoryParentId(cat) !== parentId || visited.has(cat._id)) return;
        visited.add(cat._id);
        found.push(cat.slug);
        pending.push(cat._id);
      });
    }
    return found;
  }

  function updateTab(index: number, patch: Partial<Tab>) {
    setTabs(prev => prev.map((t, i) => i === index ? { ...t, ...patch } : t));
  }

  function addTab() {
    setTabs(prev => [...prev, { label: 'New Tab', categorySlugs: [], isActive: true }]);
  }

  function removeTab(index: number) {
    setTabs(prev => prev.filter((_, i) => i !== index));
  }

  const save = useCallback(async () => {
    setSaving(true);
    try {
      // Load current settings first so we only patch topbarTabs
      const settingsRes = await apiFetch('/settings');
      const current = await settingsRes.json();
      const res = await apiFetch('/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...current, topbarTabs: tabs }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'Could not save tabs.');
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      void showAlert(err instanceof Error ? err.message : 'Could not save tabs.', 'Save failed');
    } finally {
      setSaving(false);
    }
  }, [tabs]);

  const rootCategories = categories.filter(c => !getCategoryParentId(c));

  if (loading) {
    return <div className="flex h-64 items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" /></div>;
  }

  return (
    <div className="max-w-3xl">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Storefront Tabs</h1>
          <p className="text-sm text-gray-500 mt-1">Category shortcuts shown across the top of the customer storefront.</p>
        </div>
        <button
          onClick={save}
          disabled={saving}
          className="bg-indigo-600 text-white px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2"
        >
          {saving ? 'Saving...' : saved ? '✓ Saved' : 'Save Changes'}
        </button>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 bg-gray-50/50 flex items-center justify-between">
          <div>
            <p className="text-sm font-bold text-gray-700">Navigation Tabs</p>
            <p className="text-xs text-gray-400 mt-0.5">{tabs.length} tab{tabs.length !== 1 ? 's' : ''} configured</p>
          </div>
          <button
            onClick={addTab}
            className="bg-indigo-50 text-indigo-700 px-4 py-2 rounded-lg text-sm font-bold hover:bg-indigo-100 transition-colors"
          >
            + Add Tab
          </button>
        </div>

        {tabs.length === 0 ? (
          <div className="py-16 text-center text-gray-400">
            <div className="text-4xl mb-3">🗂️</div>
            <p className="font-medium text-gray-600">No tabs yet</p>
            <p className="text-sm mt-1">Add a tab to create category shortcuts on the storefront.</p>
            <button onClick={addTab} className="mt-4 bg-indigo-600 text-white px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-indigo-700">
              + Add First Tab
            </button>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {tabs.map((tab, index) => (
              <div key={index} className="p-4 sm:p-5">
                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(200px,1.4fr)_auto] sm:items-center">
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">Tab Label</label>
                    <input
                      className={inp}
                      value={tab.label}
                      placeholder="e.g. Fruits & Veggies"
                      onChange={e => updateTab(index, { label: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">Category</label>
                    <select
                      className={inp}
                      value={tab.categorySlugs[0] || ''}
                      onChange={e => {
                        const cat = categories.find(c => c.slug === e.target.value);
                        const slugs = cat ? [cat.slug, ...getDescendantSlugs(cat._id)] : [];
                        updateTab(index, { categorySlugs: slugs, categorySlug: undefined });
                      }}
                    >
                      <option value="">Select category...</option>
                      {rootCategories.map(cat => (
                        <option key={cat._id} value={cat.slug}>{cat.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center gap-3 sm:mt-5">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={tab.isActive}
                      title={tab.isActive ? 'Active — click to hide' : 'Inactive — click to show'}
                      onClick={() => updateTab(index, { isActive: !tab.isActive })}
                      className={`relative h-7 w-12 rounded-full transition-colors shrink-0 ${tab.isActive ? 'bg-emerald-500' : 'bg-slate-300'}`}
                    >
                      <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${tab.isActive ? 'translate-x-5' : 'translate-x-0.5'}`} />
                    </button>
                    <button
                      onClick={() => removeTab(index)}
                      className="rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-xs font-bold text-red-600 hover:bg-red-100 transition-colors shrink-0"
                    >
                      Remove
                    </button>
                  </div>
                </div>
                {tab.categorySlugs.length > 1 && (
                  <p className="mt-2 text-[11px] text-gray-400">
                    Includes sub-categories: {tab.categorySlugs.slice(1).join(', ')}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}

        {tabs.length > 0 && (
          <div className="px-5 py-4 bg-gray-50/50 border-t border-gray-100 flex justify-end">
            <button
              onClick={save}
              disabled={saving}
              className="bg-indigo-600 text-white px-6 py-2.5 rounded-xl text-sm font-bold hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : saved ? '✓ Saved' : 'Save Changes'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

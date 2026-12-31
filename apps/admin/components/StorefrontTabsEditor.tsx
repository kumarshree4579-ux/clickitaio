'use client';

import type { TopbarTabData } from '../lib/settingsPayload';

export interface TabCategoryOption {
  _id: string;
  name: string;
  slug: string;
  parent?: string | { _id: string } | null;
}

const inp =
  'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300';

export function getCategoryParentId(cat: TabCategoryOption): string | null {
  if (!cat.parent) return null;
  return typeof cat.parent === 'string' ? cat.parent : cat.parent._id || null;
}

export function getDescendantCategorySlugs(
  categories: TabCategoryOption[],
  categoryId: string,
): string[] {
  const found: string[] = [];
  const visited = new Set([categoryId]);
  const pending = [categoryId];
  while (pending.length) {
    const parentId = pending.pop();
    if (!parentId) continue;
    categories.forEach(cat => {
      if (getCategoryParentId(cat) !== parentId || visited.has(cat._id)) return;
      visited.add(cat._id);
      found.push(cat.slug);
      pending.push(cat._id);
    });
  }
  return found;
}

export default function StorefrontTabsEditor({
  tabs,
  categories,
  onChange,
}: {
  tabs: TopbarTabData[];
  categories: TabCategoryOption[];
  onChange: (tabs: TopbarTabData[]) => void;
}) {
  const rootCategories = categories.filter(c => !getCategoryParentId(c));

  function updateTab(index: number, patch: Partial<TopbarTabData>) {
    onChange(tabs.map((t, i) => (i === index ? { ...t, ...patch } : t)));
  }

  function addTab() {
    onChange([...tabs, { label: 'New Tab', categorySlugs: [], isActive: true }]);
  }

  function removeTab(index: number) {
    onChange(tabs.filter((_, i) => i !== index));
  }

  if (tabs.length === 0) {
    return (
      <div className="py-12 text-center text-gray-400">
        <div className="text-4xl mb-3">🗂️</div>
        <p className="font-medium text-gray-600">No tabs yet</p>
        <p className="text-sm mt-1">Add a tab to create category shortcuts on the storefront.</p>
        <button
          type="button"
          onClick={addTab}
          className="mt-4 bg-indigo-600 text-white px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-indigo-700"
        >
          + Add First Tab
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="divide-y divide-gray-100 rounded-xl border border-slate-200">
        {tabs.map((tab, index) => {
          const selectedSlug = (tab.categorySlugs || (tab.categorySlug ? [tab.categorySlug] : []))[0] || '';
          const subSlugs = tab.categorySlugs ? tab.categorySlugs.slice(1) : [];
          return (
            <div key={tab._id || index} className="p-4 sm:p-5">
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
                    value={selectedSlug}
                    onChange={e => {
                      const cat = categories.find(c => c.slug === e.target.value);
                      const slugs = cat ? [cat.slug, ...getDescendantCategorySlugs(categories, cat._id)] : [];
                      updateTab(index, { categorySlugs: slugs, categorySlug: undefined });
                    }}
                  >
                    <option value="">Select category...</option>
                    {rootCategories.map(cat => (
                      <option key={cat._id} value={cat.slug}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-3 sm:mt-5">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={tab.isActive !== false}
                    title={tab.isActive !== false ? 'Active — click to hide' : 'Inactive — click to show'}
                    onClick={() => updateTab(index, { isActive: tab.isActive === false })}
                    className={`relative h-7 w-12 rounded-full transition-colors shrink-0 ${
                      tab.isActive !== false ? 'bg-emerald-500' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${
                        tab.isActive !== false ? 'translate-x-5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeTab(index)}
                    className="rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-xs font-bold text-red-600 hover:bg-red-100 transition-colors shrink-0"
                  >
                    Remove
                  </button>
                </div>
              </div>
              {subSlugs.length > 0 && (
                <p className="mt-2 text-[11px] text-gray-400">
                  Includes sub-categories: {subSlugs.join(', ')}
                </p>
              )}
            </div>
          );
        })}
      </div>
      <button
        type="button"
        onClick={addTab}
        className="rounded-lg bg-indigo-50 px-4 py-2.5 text-sm font-bold text-indigo-700 hover:bg-indigo-100"
      >
        + Add Tab
      </button>
    </div>
  );
}

'use client';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { apiFetch } from '../../../lib/apiFetch';

const inp = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300 transition-colors';

interface CategoryOption {
  _id: string;
  name: string;
  slug: string;
  parent: string | { _id: string } | null;
}

interface TopbarTab {
  label: string;
  categorySlug?: string;
  categorySlugs?: string[];
  isActive: boolean;
}

interface SettingsState {
  topbarTabs: TopbarTab[];
  [key: string]: unknown;
}

function getCategorySlugs(tab: TopbarTab): string[] {
  if (Array.isArray(tab.categorySlugs) && tab.categorySlugs.length) return tab.categorySlugs;
  return tab.categorySlug ? [tab.categorySlug] : [];
}

function getDescendantSlugs(categoryId: string, categories: CategoryOption[]): string[] {
  const descendants: CategoryOption[] = [];
  const visited = new Set([categoryId]);
  const pending = [categoryId];
  while (pending.length) {
    const parentId = pending.pop();
    if (!parentId) continue;
    for (const category of categories) {
      if (getParentId(category) !== parentId || visited.has(category._id)) continue;
      visited.add(category._id);
      descendants.push(category);
      pending.push(category._id);
    }
  }
  return descendants.map(category => category.slug);
}

function normalizeTab(tab: TopbarTab, categories: CategoryOption[]): TopbarTab {
  const selected = new Set(getCategorySlugs(tab));
  for (const slug of selected) {
    const category = categories.find(option => option.slug === slug);
    if (category) getDescendantSlugs(category._id, categories).forEach(descendantSlug => selected.add(descendantSlug));
  }
  const knownSlugs = new Set(categories.map(category => category.slug));
  const categorySlugs = [
    ...categories.filter(category => selected.has(category.slug)).map(category => category.slug),
    ...[...selected].filter(slug => !knownSlugs.has(slug)),
  ];
  const normalized = { ...tab, categorySlugs };
  delete normalized.categorySlug;
  return normalized;
}

function getParentId(category: CategoryOption): string | null {
  return typeof category.parent === 'string' ? category.parent : category.parent?._id || null;
}

const Card = ({ title, desc, children, extra }: {
  title: string;
  desc?: string;
  children: ReactNode;
  extra?: ReactNode;
}) => (
  <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
    <div className="px-5 py-4 border-b border-gray-50 flex items-center justify-between bg-gray-50/50">
      <div>
        <h2 className="font-semibold text-gray-800 text-sm">{title}</h2>
        {desc && <p className="text-xs text-gray-500 mt-0.5">{desc}</p>}
      </div>
      {extra && <div>{extra}</div>}
    </div>
    <div className="p-5">{children}</div>
  </div>
);

export default function TabsPage() {
  const [settings, setSettings] = useState<SettingsState | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [categories, setCategories] = useState<CategoryOption[]>([]);

  function updateSettings(update: (current: SettingsState) => SettingsState) {
    setSettings(current => current ? update(current) : current);
  }

  function updateTab(index: number, update: (tab: TopbarTab) => TopbarTab) {
    updateSettings(current => {
      const topbarTabs = [...current.topbarTabs];
      topbarTabs[index] = update(topbarTabs[index]);
      return { ...current, topbarTabs };
    });
  }

  function toggleCategory(index: number, slugs: string[], checked: boolean) {
    updateTab(index, tab => {
      const selected = new Set(getCategorySlugs(tab));
      slugs.forEach(slug => checked ? selected.add(slug) : selected.delete(slug));
      return {
        ...tab,
        categorySlugs: [...selected],
      };
    });
  }

  useEffect(() => {
    let cancelled = false;
    Promise.all([apiFetch('/settings'), apiFetch('/categories')])
      .then(async ([settingsResponse, categoriesResponse]) => {
        if (!settingsResponse.ok || !categoriesResponse.ok) throw new Error('Failed to load storefront tabs or categories.');
        const [settingsData, categoryData] = await Promise.all([
          settingsResponse.json() as Promise<SettingsState>,
          categoriesResponse.json() as Promise<unknown>,
        ]);
        if (!Array.isArray(categoryData)) throw new Error('Failed to load categories.');
        if (cancelled) return;
        setSettings({
          ...settingsData,
          topbarTabs: (settingsData.topbarTabs || []).map((tab: TopbarTab) => normalizeTab(tab, categoryData as CategoryOption[])),
        });
        setCategories(categoryData as CategoryOption[]);
      })
      .catch(error => {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : 'Failed to load storefront settings.');
      });
    return () => { cancelled = true; };
  }, []);

  async function save() {
    if (!settings) return;
    setSaving(true);
    setSaveError('');
    try {
      const response = await apiFetch('/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      if (!response.ok) throw new Error('Failed to save storefront tabs.');
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Failed to save storefront tabs.');
    } finally {
      setSaving(false);
    }
  }

  if (!settings) {
    if (loadError) return <div role="alert" className="p-6 text-sm text-red-700 bg-red-50 rounded-xl">{loadError}</div>;
    return <div className="flex items-center justify-center h-64"><div className="animate-spin w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full" /></div>;
  }

  const roots = categories.filter(category => {
    const parentId = getParentId(category);
    return !parentId || !categories.some(candidate => candidate._id === parentId);
  });
  const childrenByParent = new Map<string, CategoryOption[]>();
  for (const category of categories) {
    const parentId = getParentId(category);
    if (parentId) childrenByParent.set(parentId, [...(childrenByParent.get(parentId) || []), category]);
  }

  return (
    <div className="max-w-4xl mx-auto pb-12">
      {/* Sticky Save Button */}
      <div className="sticky top-6 z-50 w-full flex justify-end h-0 overflow-visible pointer-events-none pr-4 sm:pr-0">
        <button onClick={save} disabled={saving}
          className={`pointer-events-auto flex items-center gap-2 px-6 py-2.5 rounded-full text-[13px] font-bold tracking-wide uppercase transition-all duration-300 shadow-[0_8px_30px_rgb(0,0,0,0.08)] border ${
            saved 
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
              : 'bg-white text-gray-700 hover:text-indigo-600 hover:border-indigo-200 hover:shadow-indigo-100/50 border-gray-200/80'
          } disabled:opacity-50 disabled:cursor-not-allowed group`}
        >
          {saving ? (
            <>
              <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
              Saving...
            </>
          ) : saved ? (
            <>
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>
              Saved
            </>
          ) : (
            <>
              <svg className="w-4 h-4 text-gray-400 group-hover:text-indigo-500 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" />
              </svg>
              Save Changes
            </>
          )}
        </button>
      </div>

      <div className="flex items-center justify-between mb-8 py-4 border-b border-gray-200">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Storefront Tabs</h1>
          <p className="text-sm text-gray-500 mt-0.5">Manage category shortcuts shown in the storefront's mobile navigation.</p>
        </div>
      </div>

      <Card 
        title="Mobile Topbar Tabs" 
        desc="Choose categories for each shortcut. Main categories include their subcategories. Enable a tab and save changes to show it to customers."
        extra={
          <button onClick={() => updateSettings(current => ({
            ...current,
            topbarTabs: [...current.topbarTabs, { label: 'New Tab', categorySlugs: [], isActive: true }],
          }))}
            className="bg-indigo-50 text-indigo-600 px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-indigo-100 transition-colors shadow-sm">+ Add Tab</button>
        }
      >
        {saveError && <p role="alert" className="mb-4 text-sm text-red-700 bg-red-50 rounded-lg px-3 py-2">{saveError}</p>}
        <div className="space-y-4">
          {settings.topbarTabs.map((t, i) => (
            <div key={i} className="flex flex-col sm:flex-row gap-4 p-4 rounded-xl border border-gray-100 bg-gray-50/50 relative group">
              <div className="absolute -left-3 -top-3 w-6 h-6 bg-gray-200 text-gray-600 rounded-full flex items-center justify-center text-xs font-bold border-2 border-white shadow-sm">
                {i + 1}
              </div>
              <div className="flex-1 space-y-3">
                <div>
                  <label className="text-xs font-medium text-gray-700 mb-1 block">Tab Label (e.g. Food, Grocery)</label>
                  <input value={t.label} onChange={e => updateTab(i, tab => ({ ...tab, label: e.target.value }))}
                    className={inp} placeholder="Display Name" />
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-700 mb-1 block">Categories</label>
                  <details className="group">
                    <summary className={`${inp} flex cursor-pointer list-none items-center justify-between bg-white`}>
                      <span>
                        {getCategorySlugs(t).length
                          ? `${getCategorySlugs(t).length} categor${getCategorySlugs(t).length === 1 ? 'y' : 'ies'} selected`
                          : 'Select categories...'}
                      </span>
                      <span className="text-gray-400 transition-transform group-open:rotate-180">⌄</span>
                    </summary>
                    <div className="mt-2 max-h-64 space-y-3 overflow-y-auto rounded-lg border border-gray-200 bg-white p-3">
                      {roots.map(root => (
                        <div key={root._id}>
                          <label className="flex items-center gap-2 text-sm font-semibold text-gray-800">
                            <input
                              type="checkbox"
                              checked={getCategorySlugs(t).includes(root.slug)}
                              onChange={e => toggleCategory(i, [root.slug, ...getDescendantSlugs(root._id, categories)], e.target.checked)}
                              className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                            />
                            {root.name}
                          </label>
                          {(childrenByParent.get(root._id) || []).map(child => (
                            <label key={child._id} className="mt-2 ml-6 flex items-center gap-2 text-sm text-gray-600 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50">
                              <input
                                type="checkbox"
                                checked={getCategorySlugs(t).includes(child.slug)}
                                disabled={getCategorySlugs(t).includes(root.slug)}
                                onChange={e => toggleCategory(i, [child.slug, ...getDescendantSlugs(child._id, categories)], e.target.checked)}
                                className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                              />
                              {child.name}
                            </label>
                          ))}
                        </div>
                      ))}
                      {!categories.length && <p className="text-xs text-gray-500">No categories found.</p>}
                    </div>
                  </details>
                </div>
              </div>
              
              <div className="flex flex-row sm:flex-col justify-end gap-2 shrink-0 sm:w-28 pt-5 sm:pt-0">
                <button
                  type="button"
                  aria-pressed={t.isActive}
                  aria-label={`${t.isActive ? 'Disable' : 'Enable'} ${t.label || 'tab'}`}
                  onClick={() => updateTab(i, tab => ({ ...tab, isActive: !tab.isActive }))}
                  className={`flex-1 sm:flex-none text-xs px-3 py-2 rounded-lg font-bold transition-colors shadow-sm ${t.isActive ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200' : 'bg-gray-200 text-gray-500 hover:bg-gray-300'}`}>
                  {t.isActive ? 'Disable' : 'Enable'}
                </button>
                <button onClick={() => updateSettings(current => ({
                  ...current,
                  topbarTabs: current.topbarTabs.filter((_, idx) => idx !== i),
                }))}
                  className="flex-1 sm:flex-none text-red-500 hover:text-red-700 text-xs px-3 py-2 font-semibold bg-red-50 hover:bg-red-100 rounded-lg transition-colors">
                  Remove
                </button>
              </div>
            </div>
          ))}
          {!settings.topbarTabs.length && (
            <div className="text-center text-sm text-gray-400 py-10 border-2 border-dashed border-gray-200 rounded-xl bg-gray-50/50">
              <svg className="w-10 h-10 mx-auto text-gray-300 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 6h16M4 12h16M4 18h7" /></svg>
              No tabs configured. Click Add Tab to create one.
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

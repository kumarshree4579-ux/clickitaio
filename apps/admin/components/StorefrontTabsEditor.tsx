'use client';

import { useState } from 'react';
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

export function getCategoryDepth(
  categories: TabCategoryOption[],
  categoryId: string,
  visited = new Set<string>(),
): number {
  if (visited.has(categoryId)) return 0;
  const category = categories.find(cat => cat._id === categoryId);
  if (!category) return 0;
  const parentId = getCategoryParentId(category);
  if (!parentId) return 0;
  const nextVisited = new Set(visited);
  nextVisited.add(categoryId);
  return 1 + getCategoryDepth(categories, parentId, nextVisited);
}

export function getDirectChildren(
  categories: TabCategoryOption[],
  categoryId: string,
): TabCategoryOption[] {
  return categories
    .filter(cat => getCategoryParentId(cat) === categoryId)
    .sort((a, b) => a.name.localeCompare(b.name));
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
  const [expandedTabs, setExpandedTabs] = useState<Record<string, boolean>>({});

  function toggleExpanded(tabKey: string) {
    setExpandedTabs(current => ({ ...current, [tabKey]: !current[tabKey] }));
  }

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
          className="mt-4 min-h-11 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-700"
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
          const selectedSlugs = tab.categorySlugs || (tab.categorySlug ? [tab.categorySlug] : []);
          return (
            <div key={tab._id || index} className="p-4 sm:p-5">
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(260px,1.4fr)_auto] sm:items-start">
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
                  <label className="block text-xs font-medium text-gray-500 mb-2">Main Categories</label>
                  <div className="max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/40 p-2">
                    {categories.filter(cat => !getCategoryParentId(cat)).length === 0 ? (
                      <p className="px-3 py-4 text-xs text-gray-400">No main categories available.</p>
                    ) : (
                      <div className="space-y-1">
                        {categories
                          .filter(cat => !getCategoryParentId(cat))
                          .sort((a, b) => a.name.localeCompare(b.name))
                          .map(mainCat => {
                            const childCategories = getDirectChildren(categories, mainCat._id);
                            const descendantSlugs = getDescendantCategorySlugs(categories, mainCat._id);
                            const mainChecked = selectedSlugs.includes(mainCat.slug);
                            const tabKey = `${tab._id || index}-${mainCat._id}`;
                            const expanded = expandedTabs[tabKey] === true;

                            return (
                              <div key={mainCat._id} className="overflow-hidden rounded-lg border border-transparent bg-white">
                                <div className="flex min-h-11 items-center gap-2 px-2 py-1.5">
                                  <input
                                    type="checkbox"
                                    checked={mainChecked}
                                    onChange={e => {
                                      const mainAndChildren = [mainCat.slug, ...descendantSlugs];
                                      const slugs = e.target.checked
                                        ? [...new Set([...selectedSlugs, ...mainAndChildren])]
                                        : selectedSlugs.filter(slug => !mainAndChildren.includes(slug));
                                      updateTab(index, {
                                        categorySlugs: slugs,
                                        categorySlug: undefined,
                                      });
                                    }}
                                    className="h-4 w-4 shrink-0 accent-indigo-600"
                                    aria-label={`Select ${mainCat.name}`}
                                  />
                                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-gray-700">
                                    {mainCat.name}
                                  </span>
                                  {childCategories.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => toggleExpanded(tabKey)}
                                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-gray-400 hover:bg-slate-100 hover:text-gray-700"
                                      aria-expanded={expanded}
                                      aria-label={`${expanded ? 'Collapse' : 'Expand'} ${mainCat.name} sub-categories`}
                                    >
                                      <svg
                                        viewBox="0 0 20 20"
                                        fill="currentColor"
                                        className={`h-4 w-4 transition-transform ${expanded ? 'rotate-90' : ''}`}
                                        aria-hidden="true"
                                      >
                                        <path d="M7.2 4.2a1 1 0 0 1 1.4 0l5 5a1 1 0 0 1 0 1.4l-5 5a1 1 0 1 1-1.4-1.4l4.3-4.3-4.3-4.3a1 1 0 0 1 0-1.4Z" />
                                      </svg>
                                    </button>
                                  )}
                                </div>
                                {expanded && childCategories.length > 0 && (
                                  <div className="border-t border-slate-100 px-3 py-2 pl-7">
                                    {childCategories.map(child => (
                                      <label
                                        key={child._id}
                                        className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm text-gray-600 hover:bg-slate-50"
                                      >
                                        <input
                                          type="checkbox"
                                          checked={selectedSlugs.includes(child.slug)}
                                          onChange={e => {
                                            const slugs = e.target.checked
                                              ? [...new Set([...selectedSlugs, child.slug])]
                                              : selectedSlugs.filter(slug => slug !== child.slug);
                                            updateTab(index, {
                                              categorySlugs: slugs,
                                              categorySlug: undefined,
                                            });
                                          }}
                                          className="h-4 w-4 shrink-0 accent-indigo-600"
                                        />
                                        <span className="truncate">{child.name}</span>
                                      </label>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-3 pt-1 sm:flex-col sm:items-end sm:justify-start sm:pt-6">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={tab.isActive !== false}
                    aria-label={`${tab.label || 'Tab'} active status`}
                    title={tab.isActive !== false ? 'Active — click to hide' : 'Inactive — click to show'}
                    onClick={() => updateTab(index, { isActive: tab.isActive === false })}
                    className={`relative h-8 w-14 shrink-0 rounded-full border p-0.5 transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-indigo-300 focus:ring-offset-2 ${
                      tab.isActive !== false
                        ? 'border-emerald-500 bg-emerald-500'
                        : 'border-slate-300 bg-slate-300'
                    }`}
                  >
                    <span
                      className={`block h-6 w-6 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                        tab.isActive !== false ? 'translate-x-6' : 'translate-x-0'
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeTab(index)}
                    className="min-h-10 shrink-0 rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-xs font-bold text-red-600 transition-colors hover:bg-red-100"
                  >
                    Remove
                  </button>
                </div>
              </div>
              {selectedSlugs.length > 0 && (
                <p className="mt-2 text-[11px] text-gray-500">
                  Selected: {selectedSlugs.join(', ')}
                </p>
              )}
            </div>
          );
        })}
      </div>
      <button
        type="button"
        onClick={addTab}
        className="min-h-10 rounded-lg bg-indigo-50 px-4 py-2.5 text-sm font-bold text-indigo-700 hover:bg-indigo-100"
      >
        + Add Tab
      </button>
    </div>
  );
}

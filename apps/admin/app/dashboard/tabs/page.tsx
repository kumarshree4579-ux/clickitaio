'use client';

import { useEffect, useState, useCallback } from 'react';
import { apiFetch } from '../../../lib/apiFetch';
import { showAlert } from '@ecom/shared/dialog';
import StorefrontTabsEditor, { type TabCategoryOption } from '../../../components/StorefrontTabsEditor';
import {
  sanitizeSettingsForSave,
  type StoreSettingsData,
  type TopbarTabData,
} from '../../../lib/settingsPayload';

export default function TabsPage() {
  const [tabs, setTabs] = useState<TopbarTabData[]>([]);
  const [categories, setCategories] = useState<TabCategoryOption[]>([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch('/settings').then(async r => {
        if (!r.ok) throw new Error('Could not load settings.');
        return (await r.json()) as StoreSettingsData;
      }),
      apiFetch('/categories').then(async r => {
        if (!r.ok) throw new Error('Could not load categories.');
        return (await r.json()) as TabCategoryOption[];
      }),
    ])
      .then(([settings, cats]) => {
        if (!active) return;
        setTabs(
          (settings.topbarTabs || []).map(t => ({
            label: t.label || '',
            categorySlugs: t.categorySlugs || (t.categorySlug ? [t.categorySlug] : []),
            isActive: t.isActive !== false,
          })),
        );
        setCategories(Array.isArray(cats) ? cats : []);
      })
      .catch(() => {
        if (active) void showAlert('Could not load tabs settings.', 'Load failed');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const save = useCallback(async () => {
    const emptyLabel = tabs.some(t => !t.label.trim());
    if (emptyLabel) {
      void showAlert('Every tab must have a non-empty label.', 'Check tab labels');
      return;
    }

    setSaving(true);
    try {
      const settingsRes = await apiFetch('/settings');
      if (!settingsRes.ok) throw new Error('Could not load current settings.');
      const current = (await settingsRes.json()) as StoreSettingsData;
      const payload = sanitizeSettingsForSave({ ...current, topbarTabs: tabs });
      const res = await apiFetch('/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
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

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" />
      </div>
    );
  }

  const activeTabs = tabs.filter(tab => tab.isActive !== false).length;

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-5 bg-gradient-to-r from-indigo-50 via-white to-emerald-50 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-7">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-md">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className="h-6 w-6" strokeWidth="1.8" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16M7 4v4M12 10v4M17 16v4" />
              </svg>
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Storefront Navigation</h1>
              <p className="mt-1 max-w-xl text-sm leading-5 text-slate-500">
                Category shortcuts shown across the customer storefront. Each tab can include multiple main categories and sub-categories.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            {saving ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
            ) : saved ? (
              <span>✓</span>
            ) : null}
            {saving ? 'Saving...' : saved ? 'Saved' : 'Save Changes'}
          </button>
        </div>
        <div className="grid grid-cols-2 border-t border-slate-100 sm:grid-cols-3">
          <div className="border-r border-slate-100 px-5 py-3 sm:px-7">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Navigation tabs</p>
            <p className="mt-0.5 text-lg font-bold text-slate-800">{tabs.length}</p>
          </div>
          <div className="px-5 py-3 sm:border-r sm:border-slate-100 sm:px-7">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Active tabs</p>
            <p className="mt-0.5 text-lg font-bold text-emerald-600">{activeTabs}</p>
          </div>
          <div className="hidden border-slate-100 px-7 py-3 sm:block">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Categories</p>
            <p className="mt-0.5 text-lg font-bold text-slate-800">{categories.length}</p>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6">
          <div>
            <p className="text-sm font-bold text-slate-800">Navigation Configuration</p>
            <p className="mt-0.5 text-xs text-slate-400">Add tabs, select main categories, and expand sub-categories.</p>
          </div>
        </div>

        <div className="p-4 sm:p-6">
          <StorefrontTabsEditor tabs={tabs} categories={categories} onChange={setTabs} />
        </div>

        {tabs.length > 0 && (
          <div className="flex justify-end border-t border-slate-100 bg-slate-50/70 px-5 py-4 sm:px-6">
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="min-h-11 w-full rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
            >
              {saving ? 'Saving...' : saved ? '✓ Saved' : 'Save Changes'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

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

  return (
    <div className="max-w-3xl">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Storefront Navigation</h1>
          <p className="text-sm text-gray-500 mt-1">Category shortcuts shown across the customer storefront. Each tab can include multiple categories.</p>
        </div>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50 sm:w-auto"
        >
          {saving ? 'Saving...' : saved ? '✓ Saved' : 'Save Changes'}
        </button>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 bg-gray-50/50 flex items-center justify-between">
          <div>
            <p className="text-sm font-bold text-gray-700">Navigation Tabs</p>
            <p className="text-xs text-gray-400 mt-0.5">
              {tabs.length} tab{tabs.length !== 1 ? 's' : ''} configured
            </p>
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <StorefrontTabsEditor tabs={tabs} categories={categories} onChange={setTabs} />
        </div>

        {tabs.length > 0 && (
          <div className="px-5 py-4 bg-gray-50/50 border-t border-gray-100 flex justify-end">
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="min-h-11 w-full rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50 sm:w-auto"
            >
              {saving ? 'Saving...' : saved ? '✓ Saved' : 'Save Changes'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

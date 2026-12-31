'use client';
import { useEffect, useRef, useState, useCallback } from 'react';
import { showAlert, showConfirm } from '@ecom/shared/dialog';
import { apiFetch } from '../../../lib/apiFetch';

interface CmsPageItem {
  _id: string;
  title: string;
  slug: string;
  content?: string;
  metaTitle?: string;
  metaDescription?: string;
  isActive: boolean;
}

interface CmsPageFormState {
  title: string;
  slug: string;
  content: string;
  metaTitle: string;
  metaDescription: string;
  isActive: boolean;
}

const empty: CmsPageFormState = {
  title: '',
  slug: '',
  content: '',
  metaTitle: '',
  metaDescription: '',
  isActive: true,
};

function isSafeLinkUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}

function getStorefrontPageUrl(slug: string): string | null {
  const webUrl = process.env.NEXT_PUBLIC_WEB_URL?.trim().replace(/\/+$/, '');
  if (!webUrl) return null;
  return `${webUrl}/pages/${encodeURIComponent(slug)}`;
}

function RichEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const lastEmittedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    if (lastEmittedRef.current === value) return;
    if (ref.current.innerHTML !== value) {
      ref.current.innerHTML = value;
    }
  }, [value]);

  function exec(cmd: string, val?: string) {
    ref.current?.focus();
    document.execCommand(cmd, false, val);
    if (ref.current) {
      const html = ref.current.innerHTML;
      lastEmittedRef.current = html;
      onChange(html);
    }
  }

  function handleInput() {
    if (ref.current) {
      const html = ref.current.innerHTML;
      lastEmittedRef.current = html;
      onChange(html);
    }
  }

  const btn = (label: string, cmd: string, val?: string, title?: string) => (
    <button
      type="button"
      title={title || label}
      onMouseDown={e => {
        e.preventDefault();
        exec(cmd, val);
      }}
      className="px-2 py-1 text-sm rounded hover:bg-gray-200 text-gray-700 font-medium transition-colors"
    >
      {label}
    </button>
  );

  return (
    <div className="border border-gray-200 rounded-xl overflow-hidden">
      <div className="flex flex-wrap items-center gap-0.5 px-2 py-1.5 bg-gray-50 border-b border-gray-200">
        {btn('B', 'bold')}
        {btn('I', 'italic')}
        {btn('U', 'underline')}
        <div className="w-px h-5 bg-gray-300 mx-1" />
        {btn('H1', 'formatBlock', '<h1>', 'Heading 1')}
        {btn('H2', 'formatBlock', '<h2>', 'Heading 2')}
        {btn('H3', 'formatBlock', '<h3>', 'Heading 3')}
        {btn('P', 'formatBlock', '<p>', 'Paragraph')}
        <div className="w-px h-5 bg-gray-300 mx-1" />
        {btn('• List', 'insertUnorderedList')}
        {btn('1. List', 'insertOrderedList')}
        <div className="w-px h-5 bg-gray-300 mx-1" />
        {btn('" Quote', 'formatBlock', '<blockquote>', 'Blockquote')}
        <div className="w-px h-5 bg-gray-300 mx-1" />
        <button
          type="button"
          title="Insert Link"
          onMouseDown={e => {
            e.preventDefault();
            const url = window.prompt('Enter URL (https://... or /path):');
            if (!url) return;
            if (!isSafeLinkUrl(url)) {
              void showAlert('Only http, https, mailto, tel, or relative / links are allowed.', 'Invalid URL');
              return;
            }
            exec('createLink', url.trim());
          }}
          className="px-2 py-1 text-sm rounded hover:bg-gray-200 text-gray-700 transition-colors"
        >
          🔗
        </button>
        <button
          type="button"
          title="Remove Link"
          onMouseDown={e => {
            e.preventDefault();
            exec('unlink');
          }}
          className="px-2 py-1 text-sm rounded hover:bg-gray-200 text-gray-700 transition-colors"
        >
          🔗✕
        </button>
        <div className="w-px h-5 bg-gray-300 mx-1" />
        <button
          type="button"
          title="Clear formatting"
          onMouseDown={e => {
            e.preventDefault();
            exec('removeFormat');
          }}
          className="px-2 py-1 text-sm rounded hover:bg-gray-200 text-gray-500 transition-colors"
        >
          ✕ Format
        </button>
      </div>
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        onInput={handleInput}
        className="min-h-[280px] p-4 text-sm text-gray-800 focus:outline-none
          [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:mb-3 [&_h1]:mt-4
          [&_h2]:text-xl [&_h2]:font-bold [&_h2]:mb-2 [&_h2]:mt-4 [&_h2]:border-b [&_h2]:pb-1
          [&_h3]:text-base [&_h3]:font-semibold [&_h3]:mb-2 [&_h3]:mt-3
          [&_p]:mb-3 [&_p]:leading-relaxed
          [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:mb-3 [&_ul]:space-y-1
          [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:mb-3 [&_ol]:space-y-1
          [&_blockquote]:border-l-4 [&_blockquote]:border-indigo-400 [&_blockquote]:pl-4 [&_blockquote]:italic [&_blockquote]:text-gray-600 [&_blockquote]:my-3
          [&_a]:text-blue-600 [&_a]:underline
          [&_strong]:font-bold"
      />
    </div>
  );
}

export default function AdminPagesPage() {
  const [pages, setPages] = useState<CmsPageItem[]>([]);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState<CmsPageFormState>(empty);
  const [editing, setEditing] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [tab, setTab] = useState<'visual' | 'html'>('visual');

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/pages/admin');
      const data = (await res.json().catch(() => ({}))) as CmsPageItem[] | { error?: string };
      if (!res.ok) {
        throw new Error(!Array.isArray(data) && data.error ? data.error : 'Could not load CMS pages.');
      }
      setPages(Array.isArray(data) ? data : []);
      setLoadError('');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load CMS pages.');
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  function autoSlug(title: string) {
    return title.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
  }

  async function save() {
    try {
      const url = editing ? `/pages/${editing}` : '/pages';
      const res = await apiFetch(url, {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const e = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        void showAlert(e.error || 'Could not save page', 'Could not save page');
        return;
      }
      setForm(empty);
      setEditing(null);
      setShowForm(false);
      await load();
    } catch {
      void showAlert('Could not save page', 'Could not save page');
    }
  }

  async function del(id: string) {
    if (!(await showConfirm('Delete page?', 'Delete page?'))) return;
    const res = await apiFetch(`/pages/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      void showAlert(data.error || 'Could not delete page.', 'Delete failed');
      return;
    }
    await load();
  }

  async function openEdit(p: CmsPageItem) {
    try {
      const res = await apiFetch(`/pages/${encodeURIComponent(p.slug)}`);
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        void showAlert(data.error || `Unable to load page (HTTP ${res.status})`, 'Could not load page');
        return;
      }

      const page = (await res.json()) as CmsPageItem;
      if (typeof page.content !== 'string') {
        void showAlert('Page content is missing from the API response.', 'Could not load page');
        return;
      }

      setForm({
        title: page.title || '',
        slug: page.slug || '',
        content: page.content,
        metaTitle: page.metaTitle || '',
        metaDescription: page.metaDescription || '',
        isActive: page.isActive !== false,
      });
      setEditing(page._id);
      setShowForm(true);
      setTab('visual');
    } catch (error) {
      console.error('Failed to load CMS page for editing:', error);
      void showAlert('Unable to load page content. Please try again.', 'Could not load page');
    }
  }

  function openNew() {
    setForm(empty);
    setEditing(null);
    setShowForm(true);
    setTab('visual');
  }

  const editPreviewUrl = editing && form.slug ? getStorefrontPageUrl(form.slug) : null;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-800">CMS Pages</h1>
        <button type="button" onClick={openNew} className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-blue-700">
          + New Page
        </button>
      </div>

      {loadError && (
        <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {loadError}
        </div>
      )}

      {showForm && (
        <div className="bg-white rounded-xl shadow p-5 mb-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-gray-700">{editing ? 'Edit' : 'New'} Page</h2>
            <button type="button" onClick={() => setShowForm(false)} className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Title</label>
              <input
                placeholder="e.g. About Us"
                value={form.title}
                onChange={e => setForm(f => ({ ...f, title: e.target.value, slug: editing ? f.slug : autoSlug(e.target.value) }))}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Slug</label>
              <input
                placeholder="e.g. about, privacy, faq"
                value={form.slug}
                onChange={e => setForm(f => ({ ...f, slug: e.target.value }))}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-300"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center gap-1 mb-2">
              <label className="text-xs font-medium text-gray-600 mr-2">Content</label>
              <button
                type="button"
                onClick={() => setTab('visual')}
                className={`px-3 py-1 text-xs rounded-lg transition-colors ${tab === 'visual' ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
              >
                Visual
              </button>
              <button
                type="button"
                onClick={() => setTab('html')}
                className={`px-3 py-1 text-xs rounded-lg transition-colors ${tab === 'html' ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
              >
                HTML
              </button>
            </div>
            {tab === 'visual' ? (
              <RichEditor value={form.content} onChange={v => setForm(f => ({ ...f, content: v }))} />
            ) : (
              <textarea
                value={form.content}
                onChange={e => setForm(f => ({ ...f, content: e.target.value }))}
                className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-300 min-h-[280px]"
              />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Meta Title (SEO)</label>
              <input
                placeholder="SEO title"
                value={form.metaTitle}
                onChange={e => setForm(f => ({ ...f, metaTitle: e.target.value }))}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Meta Description (SEO)</label>
              <input
                placeholder="SEO description"
                value={form.metaDescription}
                onChange={e => setForm(f => ({ ...f, metaDescription: e.target.value }))}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={e => setForm(f => ({ ...f, isActive: e.target.checked }))}
              className="w-4 h-4 accent-blue-600"
            />
            <span>Published on storefront</span>
          </label>

          <div className="flex gap-2 pt-1">
            <button type="button" onClick={() => void save()} className="bg-blue-600 text-white px-5 py-2 rounded-lg text-sm hover:bg-blue-700 font-medium">
              Save Page
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="border border-gray-200 px-5 py-2 rounded-lg text-sm hover:bg-gray-50">
              Cancel
            </button>
            {editPreviewUrl && (
              <a href={editPreviewUrl} target="_blank" rel="noreferrer" className="ml-auto text-xs text-blue-600 hover:underline flex items-center gap-1">
                Preview ↗
              </a>
            )}
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl shadow overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wide">
            <tr>
              <th className="px-4 py-3 text-left">Title</th>
              <th className="px-4 py-3 text-left">Slug</th>
              <th className="px-4 py-3 text-left">Status</th>
              <th className="px-4 py-3 text-left hidden sm:table-cell">URL</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y">
            {pages.map(p => {
              const pageUrl = getStorefrontPageUrl(p.slug);
              return (
                <tr key={p._id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-800">{p.title}</td>
                  <td className="px-4 py-3 font-mono text-xs text-gray-500">{p.slug}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs ${p.isActive !== false ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                      {p.isActive !== false ? 'Active' : 'Draft'}
                    </span>
                  </td>
                  <td className="px-4 py-3 hidden sm:table-cell">
                    {pageUrl ? (
                      <a href={pageUrl} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline text-xs">
                        /pages/{p.slug}
                      </a>
                    ) : (
                      <span className="font-mono text-xs text-gray-500">/pages/{p.slug}</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-3 justify-end">
                      <button type="button" onClick={() => void openEdit(p)} className="text-blue-600 hover:underline text-xs font-medium">
                        Edit
                      </button>
                      <button type="button" onClick={() => void del(p._id)} className="text-red-500 hover:underline text-xs font-medium">
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {pages.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-gray-400 text-sm">
                  No pages yet. Create your first page.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

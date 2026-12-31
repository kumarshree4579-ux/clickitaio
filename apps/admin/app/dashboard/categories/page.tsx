/* eslint-disable @next/next/no-img-element */
'use client';
import React, { useEffect, useState, useRef, useCallback } from 'react';
import ReactCrop, { type Crop, type PixelCrop, centerCrop, makeAspectCrop } from 'react-image-crop';
import { showAlert, showConfirm } from '@ecom/shared/dialog';
import 'react-image-crop/dist/ReactCrop.css';
import { apiFetch } from '../../../lib/apiFetch';
import { getStoredAdminUser, type AdminRole } from '../../../lib/auth';
import { exportToCSV } from '../../../lib/exportCsv';

interface Category {
  _id: string;
  name: string;
  slug: string;
  parent?: { _id: string; name: string } | string | null;
  isActive: boolean;
  image?: string;
  isFallbackImage?: boolean;
  description?: string;
  sortOrder?: number;
}

function getParentId(category: Category): string | null {
  if (!category.parent) return null;
  return typeof category.parent === 'string' ? category.parent : category.parent._id || null;
}

async function getCroppedImg(image: HTMLImageElement, crop: PixelCrop): Promise<Blob> {
  const canvas = document.createElement('canvas');
  const scaleX = image.naturalWidth / image.width;
  const scaleY = image.naturalHeight / image.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No 2d context');

  const pixelRatio = window.devicePixelRatio;
  canvas.width = crop.width * pixelRatio;
  canvas.height = crop.height * pixelRatio;
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  ctx.imageSmoothingQuality = 'high';

  ctx.drawImage(
    image,
    crop.x * scaleX,
    crop.y * scaleY,
    crop.width * scaleX,
    crop.height * scaleY,
    0,
    0,
    crop.width,
    crop.height,
  );

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      blob => {
        if (!blob) {
          reject(new Error('Canvas is empty'));
          return;
        }
        resolve(blob);
      },
      'image/webp',
      0.95,
    );
  });
}

export default function CategoriesPage() {
  const [userRole, setUserRole] = useState<AdminRole | null>(null);
  const [cats, setCats] = useState<Category[]>([]);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState({ name: '', slug: '', parent: '', description: '', image: '', isActive: true });
  const [editing, setEditing] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const dragOrder = useRef<{ parentId: string | null; draggedId: string; ids: string[]; changed: boolean } | null>(null);

  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [isExpandAll, setIsExpandAll] = useState(false);

  const [cropSrc, setCropSrc] = useState<string>('');
  const [crop, setCrop] = useState<Crop>();
  const [completedCrop, setCompletedCrop] = useState<PixelCrop>();
  const imgRef = useRef<HTMLImageElement>(null);
  const [showCropModal, setShowCropModal] = useState(false);
  const [isCroppingUrl, setIsCroppingUrl] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/categories');
      const data = (await res.json().catch(() => ({}))) as Category[] | { error?: string };
      if (!res.ok) {
        throw new Error(!Array.isArray(data) && data.error ? data.error : 'Could not load categories.');
      }
      setCats(Array.isArray(data) ? data : []);
      setLoadError('');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load categories.');
    }
  }, []);

  useEffect(() => {
    const stored = getStoredAdminUser();
    const timer = window.setTimeout(() => {
      setUserRole(stored?.role ?? null);
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function saveOrder(ids: string[]) {
    setSavingOrder(true);
    try {
      const res = await apiFetch('/categories/reorder', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });
      if (!res.ok) throw new Error('Could not save category order.');
    } finally {
      setSavingOrder(false);
    }
  }

  function onCategoryDragStart(e: React.DragEvent<HTMLTableRowElement>, category: Category) {
    if (searchQuery || savingOrder) {
      e.preventDefault();
      return;
    }
    const parentId = getParentId(category);
    const siblings = cats.filter(item => getParentId(item) === parentId);
    dragOrder.current = { parentId, draggedId: category._id, ids: siblings.map(item => item._id), changed: false };
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', category._id);
  }

  function onCategoryDragOver(e: React.DragEvent<HTMLTableRowElement>, target: Category) {
    e.preventDefault();
    const order = dragOrder.current;
    if (!order || getParentId(target) !== order.parentId) return;
    const from = order.ids.indexOf(order.draggedId);
    const to = order.ids.indexOf(target._id);
    if (from < 0 || to < 0 || from === to) return;
    const ids = [...order.ids];
    const [moved] = ids.splice(from, 1);
    ids.splice(to, 0, moved);
    order.ids = ids;
    order.changed = true;
    setCats(previous => {
      const next = [...previous];
      const siblingPositions = previous
        .map((item, index) => (getParentId(item) === order.parentId ? index : -1))
        .filter(index => index >= 0);
      const byId = new Map(previous.map(item => [item._id, item]));
      siblingPositions.forEach((position, index) => {
        const item = byId.get(ids[index]);
        if (item) next[position] = item;
      });
      return next;
    });
  }

  async function onCategoryDragEnd() {
    const order = dragOrder.current;
    dragOrder.current = null;
    if (!order?.changed) return;
    try {
      await saveOrder(order.ids);
    } catch (error) {
      void showAlert(error instanceof Error ? error.message : 'Could not save category order.', 'Reorder failed');
      await load();
    }
  }

  function autoSlug(name: string) {
    return name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
  }

  function onSelectFile(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.files && e.target.files.length > 0) {
      const reader = new FileReader();
      reader.addEventListener('load', () => {
        setCropSrc(reader.result?.toString() || '');
        setIsCroppingUrl(false);
        setShowCropModal(true);
      });
      reader.readAsDataURL(e.target.files[0]);
    }
  }

  function onImageLoad(e: React.SyntheticEvent<HTMLImageElement>) {
    const { width, height } = e.currentTarget;
    const cropWidthInPercent = (Math.min(width, height) / width) * 100;

    const defaultCrop = centerCrop(
      makeAspectCrop({ unit: '%', width: cropWidthInPercent }, 1, width, height),
      width,
      height,
    );
    setCrop(defaultCrop);
  }

  async function uploadBlob(blob: Blob, filename: string) {
    try {
      const formData = new FormData();
      formData.append('file', blob, filename);
      const res = await apiFetch('/uploads?folder=categories', {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (res.ok && data.url) setForm(f => ({ ...f, image: data.url! }));
      else void showAlert(data.error || 'Upload failed', 'Upload failed');
    } catch (e) {
      void showAlert('Upload failed: ' + (e as Error).message, 'Upload failed');
    }
  }

  async function handleCropApply() {
    if (!imgRef.current || !completedCrop) return;
    try {
      setUploading(true);
      setShowCropModal(false);
      const blob = await getCroppedImg(imgRef.current, completedCrop);
      await uploadBlob(blob, isCroppingUrl ? 'cropped_url_image.webp' : 'cropped_image.webp');
    } catch (e) {
      void showAlert('Failed to crop image. ' + (e as Error).message, 'Image crop failed');
    } finally {
      setUploading(false);
      setCropSrc('');
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function save() {
    try {
      const url = editing ? `/categories/${editing}` : '/categories';
      const res = await apiFetch(url, {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, parent: form.parent || null }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; details?: unknown };
      if (!res.ok) {
        void showAlert(data.error || JSON.stringify(data.details), 'Could not save category');
        return;
      }
      setForm({ name: '', slug: '', parent: '', description: '', image: '', isActive: true });
      setEditing(null);
      setShowForm(false);
      await load();
    } catch {
      void showAlert('Could not save category', 'Could not save category');
    }
  }

  async function del(id: string) {
    if (!(await showConfirm('Delete this category?', 'Delete category?'))) return;
    const res = await apiFetch(`/categories/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      void showAlert(data.error || 'Could not delete category.', 'Delete failed');
      return;
    }
    await load();
  }

  function edit(c: Category) {
    setForm({
      name: c.name,
      slug: c.slug,
      parent: getParentId(c) || '',
      description: c.description || '',
      image: c.isFallbackImage ? '' : c.image || '',
      isActive: c.isActive,
    });
    setEditing(c._id);
    setShowForm(true);
  }

  const query = searchQuery.toLowerCase();
  const matches = new Set<string>();
  cats.forEach(c => {
    if (c.name.toLowerCase().includes(query) || c.slug.toLowerCase().includes(query)) {
      matches.add(c._id);
      const pid = getParentId(c);
      if (pid) matches.add(pid);
    }
  });

  const filteredCats = searchQuery ? cats.filter(c => matches.has(c._id)) : cats;
  const topLevel = filteredCats.filter(c => !getParentId(c));
  const getChildren = (parentId: string) => filteredCats.filter(c => getParentId(c) === parentId);

  function handleSearchChange(value: string) {
    setSearchQuery(value);
    const trimmed = value.toLowerCase();
    if (trimmed) {
      const parentsWithMatchingChildren = new Set<string>();
      cats.forEach(c => {
        const pid = getParentId(c);
        if (pid && (c.name.toLowerCase().includes(trimmed) || c.slug.toLowerCase().includes(trimmed))) {
          parentsWithMatchingChildren.add(pid);
        }
      });
      setExpandedIds(parentsWithMatchingChildren);
      setIsExpandAll(false);
    }
  }

  function toggleExpand(id: string) {
    if (isExpandAll) {
      setIsExpandAll(false);
      const newSet = new Set(topLevel.map(c => c._id));
      newSet.delete(id);
      setExpandedIds(newSet);
    } else {
      setExpandedIds(prev => {
        const next = new Set(prev);
        if (next.has(id)) {
          next.delete(id);
        } else {
          next.clear();
          next.add(id);
        }
        return next;
      });
    }
  }

  function toggleExpandAll() {
    if (isExpandAll) {
      setIsExpandAll(false);
      setExpandedIds(new Set());
    } else {
      setIsExpandAll(true);
      setExpandedIds(new Set(topLevel.map(c => c._id)));
    }
  }

  const renderRow = (c: Category, depth = 0) => {
    const children = getChildren(c._id);
    const hasChildren = children.length > 0;
    const isExpanded = isExpandAll || expandedIds.has(c._id);

    return (
      <React.Fragment key={c._id}>
        <tr
          draggable={!searchQuery && !savingOrder}
          onDragStart={e => onCategoryDragStart(e, c)}
          onDragOver={e => onCategoryDragOver(e, c)}
          onDragEnd={() => void onCategoryDragEnd()}
          title={searchQuery ? undefined : 'Click and hold to drag and reorder'}
          className={`hover:bg-gray-50 border-b border-gray-100 ${depth > 0 ? 'bg-gray-50/50' : 'bg-white'} ${searchQuery ? '' : 'cursor-grab active:cursor-grabbing'}`}
        >
          <td className="px-4 py-3">
            <div className="flex items-center gap-3" style={{ paddingLeft: `${depth * 2.5}rem` }}>
              <span className="text-gray-300 select-none" aria-hidden="true">⠿</span>
              {depth === 0 ? (
                <button
                  type="button"
                  onClick={() => hasChildren && toggleExpand(c._id)}
                  className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors ${hasChildren ? 'text-gray-500 hover:bg-gray-200' : 'text-transparent cursor-default'}`}
                >
                  <svg className={`w-5 h-5 transform transition-transform ${isExpanded ? 'rotate-90' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                </button>
              ) : (
                <div className="w-7 h-7 flex items-center justify-center text-gray-300">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                </div>
              )}
              <div className="w-12 h-12 rounded-xl overflow-hidden bg-gray-100 flex items-center justify-center shrink-0 border border-gray-200 shadow-sm">
                {c.image ? (
                  <img src={c.image} alt={c.name} className={`w-full h-full object-cover ${c.isFallbackImage ? 'opacity-50' : ''}`} />
                ) : (
                  <svg className="w-6 h-6 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                )}
              </div>
              <div className="flex flex-col">
                <span className="font-bold text-gray-900 text-sm">
                  {c.name}{' '}
                  {hasChildren && (
                    <span className="ml-2 text-xs font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">{children.length} sub</span>
                  )}
                </span>
                <span className="text-xs text-gray-500 font-mono mt-0.5">{c.slug}</span>
              </div>
            </div>
          </td>
          <td className="px-4 py-3">
            <span className={`px-2.5 py-1 rounded-full text-xs font-bold shadow-sm ${c.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
              {c.isActive ? 'Active' : 'Inactive'}
            </span>
          </td>
          <td className="px-4 py-3 text-right">
            <div className="flex items-center justify-end gap-4">
              <button type="button" onClick={() => edit(c)} className="text-indigo-600 hover:text-indigo-900 text-sm font-bold transition-colors">
                Edit
              </button>
              {userRole === 'super_admin' && (
                <button type="button" onClick={() => void del(c._id)} className="text-red-500 hover:text-red-700 text-sm font-bold transition-colors">
                  Delete
                </button>
              )}
            </div>
          </td>
        </tr>
        {isExpanded && children.map(child => renderRow(child, depth + 1))}
      </React.Fragment>
    );
  };

  return (
    <div className="max-w-6xl mx-auto pb-10 relative">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-8 gap-4">
        <h1 className="text-2xl font-bold text-gray-900">Categories</h1>
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => exportToCSV('categories_export', cats)} className="bg-white border border-gray-200 text-gray-700 px-4 py-2 rounded-xl text-sm font-bold hover:bg-gray-50 flex items-center gap-2 shadow-sm transition-all">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
            Export CSV
          </button>
          <button type="button" onClick={toggleExpandAll} className="px-4 py-2 rounded-xl text-sm font-bold border border-gray-200 text-gray-700 hover:bg-gray-50 bg-white shadow-sm transition-all">
            {isExpandAll ? 'Collapse All' : 'Expand All'}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowForm(true);
              setEditing(null);
              setForm({ name: '', slug: '', parent: '', description: '', image: '', isActive: true });
            }}
            className="bg-indigo-600 text-white px-5 py-2 rounded-xl text-sm font-bold hover:bg-indigo-700 shadow-md shadow-indigo-200 transition-all"
          >
            + Add Category
          </button>
        </div>
      </div>

      {loadError && (
        <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {loadError}
        </div>
      )}

      <div className="mb-6 relative">
        <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
          <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
        </div>
        <input
          type="text"
          placeholder="Search categories by name or slug..."
          value={searchQuery}
          onChange={e => handleSearchChange(e.target.value)}
          className="w-full pl-11 pr-4 py-3 border border-gray-200 rounded-2xl shadow-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm font-medium text-gray-800 placeholder-gray-400 transition-shadow"
        />
        <p className="mt-2 text-xs text-gray-500">
          {savingOrder
            ? 'Saving category order...'
            : searchQuery
              ? 'Clear search to reorder categories.'
              : 'Click and hold a category or expanded subcategory to reorder. Changes save automatically.'}
        </p>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-gray-900/40 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl p-8 w-full max-w-lg overflow-y-auto max-h-[90vh] border border-gray-100">
            <h2 className="text-xl font-extrabold text-gray-900 mb-6">{editing ? 'Edit' : 'New'} Category</h2>

            <div className="space-y-5">
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1.5">Name</label>
                <input
                  placeholder="e.g. Living Room"
                  value={form.name}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value, slug: editing ? f.slug : autoSlug(e.target.value) }))}
                  className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm font-medium focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1.5">Slug</label>
                <input
                  placeholder="living-room"
                  value={form.slug}
                  onChange={e => setForm(f => ({ ...f, slug: e.target.value }))}
                  className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm font-medium focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all font-mono"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1.5">Parent Category</label>
                <select
                  value={form.parent}
                  onChange={e => setForm(f => ({ ...f, parent: e.target.value }))}
                  className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm font-medium focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all"
                >
                  <option value="">None (Top Level)</option>
                  {cats
                    .filter(c => !getParentId(c) && c._id !== editing)
                    .map(c => (
                      <option key={c._id} value={c._id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1.5">Description (optional)</label>
                <textarea
                  placeholder="Category description..."
                  value={form.description}
                  onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                  className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm font-medium focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all resize-none h-20"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1.5">Category Image (optional)</label>
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-xl overflow-hidden bg-gray-50 border border-gray-200 flex items-center justify-center shrink-0">
                    {form.image ? (
                      <img src={form.image} alt="preview" className="w-full h-full object-cover" />
                    ) : (
                      <svg className="w-6 h-6 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                    )}
                  </div>
                  <div className="flex-1">
                    <input type="file" ref={fileRef} className="hidden" accept="image/*" onChange={onSelectFile} />
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      disabled={uploading}
                      className="bg-white border border-gray-200 text-gray-700 px-4 py-2 rounded-xl text-sm font-bold hover:bg-gray-50 shadow-sm transition-all disabled:opacity-50 flex items-center gap-2"
                    >
                      {uploading ? (
                        <>
                          <svg className="animate-spin w-4 h-4 text-gray-500" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" /></svg>
                          Uploading...
                        </>
                      ) : (
                        <>
                          <svg className="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                          Upload &amp; Crop Image
                        </>
                      )}
                    </button>
                    <p className="text-[11px] text-gray-500 mt-2 font-medium">Leave empty to auto-use first product image</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 mt-3">
                  <input
                    placeholder="Or enter Image URL"
                    value={form.image}
                    onChange={e => setForm(f => ({ ...f, image: e.target.value }))}
                    className="flex-1 border border-gray-200 rounded-xl px-4 py-2.5 text-sm font-medium focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all"
                  />
                  {form.image && (
                    <button
                      type="button"
                      onClick={() => {
                        setCropSrc(form.image);
                        setIsCroppingUrl(true);
                        setShowCropModal(true);
                      }}
                      className="shrink-0 bg-indigo-50 text-indigo-700 px-3 py-2.5 rounded-xl text-sm font-bold border border-indigo-200 hover:bg-indigo-100 transition-colors"
                    >
                      Crop URL
                    </button>
                  )}
                </div>
              </div>

              <div className="pt-2 border-t border-gray-100 flex items-center gap-3">
                <input type="checkbox" id="isActive" checked={form.isActive} onChange={e => setForm(f => ({ ...f, isActive: e.target.checked }))} className="w-5 h-5 rounded text-indigo-600 focus:ring-indigo-500 border-gray-300" />
                <label htmlFor="isActive" className="text-sm font-bold text-gray-700 cursor-pointer">
                  Category is active on Storefront
                </label>
              </div>
            </div>

            <div className="flex gap-3 mt-8">
              <button
                type="button"
                onClick={() => void save()}
                className="flex-1 bg-indigo-600 text-white px-4 py-3 rounded-xl text-sm font-bold hover:bg-indigo-700 shadow-md shadow-indigo-200 transition-all"
              >
                Save Category
              </button>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="flex-1 bg-white border border-gray-200 px-4 py-3 rounded-xl text-sm font-bold text-gray-700 hover:bg-gray-50 shadow-sm transition-all"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {showCropModal && cropSrc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/80 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl p-6 w-full max-w-2xl overflow-hidden border border-gray-100 flex flex-col max-h-[90vh]">
            <h2 className="text-xl font-extrabold text-gray-900 mb-4">Crop Category Image</h2>
            <p className="text-sm text-gray-500 mb-4">Drag to move and resize the square box to frame your icon perfectly.</p>

            <div className="flex-1 min-h-0 overflow-auto flex items-center justify-center bg-gray-50 rounded-2xl border border-gray-200 p-4">
              <ReactCrop crop={crop} onChange={(_, percentCrop) => setCrop(percentCrop)} onComplete={c => setCompletedCrop(c)} aspect={1} circularCrop>
                <img
                  ref={imgRef}
                  alt="Crop preview"
                  src={cropSrc}
                  onLoad={onImageLoad}
                  crossOrigin={isCroppingUrl ? 'anonymous' : undefined}
                  className="max-w-full max-h-[50vh] object-contain"
                  onError={() => {
                    if (isCroppingUrl) {
                      void showAlert('This external URL blocks image cropping due to CORS. Please save the image and upload it manually instead.', 'Cannot crop this image');
                      setShowCropModal(false);
                      setCropSrc('');
                    }
                  }}
                />
              </ReactCrop>
            </div>

            <div className="flex gap-3 mt-6">
              <button
                type="button"
                onClick={() => void handleCropApply()}
                className="flex-1 bg-indigo-600 text-white px-4 py-3 rounded-xl text-sm font-bold hover:bg-indigo-700 shadow-md shadow-indigo-200 transition-all flex items-center justify-center gap-2"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                Apply Crop
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCropModal(false);
                  setCropSrc('');
                  if (fileRef.current) fileRef.current.value = '';
                }}
                className="flex-1 bg-white border border-gray-200 px-4 py-3 rounded-xl text-sm font-bold text-gray-700 hover:bg-gray-50 shadow-sm transition-all"
              >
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
              <th className="px-11 py-4 text-left font-bold text-xs uppercase tracking-wider">Category</th>
              <th className="px-4 py-4 text-left font-bold text-xs uppercase tracking-wider">Status</th>
              <th className="px-4 py-4 text-right font-bold text-xs uppercase tracking-wider">Actions</th>
            </tr>
          </thead>
          <tbody>
            {topLevel.map(c => renderRow(c, 0))}
            {topLevel.length === 0 && (
              <tr>
                <td colSpan={3} className="px-4 py-16 text-center">
                  <div className="flex flex-col items-center justify-center">
                    <svg className="w-12 h-12 text-gray-300 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 002-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>
                    <span className="text-gray-500 font-medium">No categories found matching your search.</span>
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

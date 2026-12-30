'use client';
import { useEffect, useState, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { showAlert, showConfirm } from '@ecom/shared/dialog';

import API from '../../../lib/api';
import { exportToCSV } from '../../../lib/exportCsv';
const token = () => localStorage.getItem('token');

interface Product { _id: string; name: string; sku: string; sellingPrice: number; mrp: number; stock: number; status: string; category?: { _id: string; name: string }; subCategory?: { name: string }; brand?: { name: string }; images?: { url: string }[]; variants?: any[]; }
interface Category { _id: string; name: string; parent?: string | { _id: string }; }
interface Brand { _id: string; name: string; }
interface Variant { label: string; mrp: string; sellingPrice: string; stock: string; sku: string; image: string; }

const F = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div>
    <label className="block text-xs font-medium text-gray-500 mb-1">{label}</label>
    {children}
  </div>
);

const inp = "w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300";

function CreatableSelect({ options, value, onChange, placeholder, onAdd, disabled }: any) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const selected = options.find((o: any) => o._id === value);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const filtered = options.filter((o: any) => o.name.toLowerCase().includes(search.toLowerCase()));
  const showAdd = search && !options.find((o: any) => o.name.toLowerCase() === search.toLowerCase());

  return (
    <div className="relative" ref={ref}>
      <div 
        className={`w-full border border-gray-200 rounded-lg px-3 py-2 text-sm cursor-pointer flex justify-between items-center ${disabled ? 'bg-gray-50 opacity-60 pointer-events-none' : 'bg-white'}`}
        onClick={() => !disabled && setOpen(!open)}
      >
        <span className={selected ? 'text-gray-900' : 'text-gray-500'}>{selected ? selected.name : placeholder}</span>
        <span className="text-gray-400 text-xs">▼</span>
      </div>
      {open && (
        <div className="absolute z-10 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-60 flex flex-col">
          <div className="p-2 shrink-0 bg-white border-b border-gray-100">
            <input 
              autoFocus
              className="w-full border border-gray-200 rounded px-2 py-1.5 text-sm focus:outline-none"
              placeholder="Search or type to add..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            
          </div>
          <div className="overflow-y-auto">
            {filtered.map((o: any) => (
              <div key={o._id} className="px-3 py-2 text-sm hover:bg-gray-50 cursor-pointer"
                onClick={() => { onChange(o._id); setOpen(false); setSearch(''); }}>
                {o.name}
              </div>
            ))}
            {showAdd && (
              <div className="px-3 py-2 text-sm text-indigo-600 hover:bg-indigo-50 cursor-pointer font-medium"
                onClick={async () => {
                  const newCat = await onAdd(search);
                  if (newCat) { onChange(newCat._id); setOpen(false); setSearch(''); }
                }}>
                + Add "{search}"
              </div>
            )}
            {filtered.length === 0 && !showAdd && <div className="px-3 py-2 text-sm text-gray-400">No options</div>}
          </div>
        </div>
      )}
    </div>
  );
}

const emptyVariant = (): Variant => ({ label: '', mrp: '', sellingPrice: '', stock: '0', sku: '', image: '' });

const emptyForm = {
  name: '', sku: '', slug: '', mrp: '', sellingPrice: '', costPrice: '', gst: '0',
  stock: '0', minStock: '0', category: '', subCategory: '', brand: '', description: '', shortDescription: '',
  status: 'active', isFeatured: false, isNewArrival: false, isBestSeller: false, isTrending: false,
  tags: '', weight: '', warranty: '', returnPolicy: '', metaTitle: '', metaDescription: '',
  images: [] as { url: string; alt?: string }[],
  variants: [] as Variant[],
};

export default function ProductsPage() {
  const searchParams = useSearchParams();
  const initialPage = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
  const [products, setProducts] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(initialPage);
  const [statusUpdating, setStatusUpdating] = useState<Set<string>>(new Set());
  const [cats, setCats] = useState<Category[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [form, setForm] = useState<any>(emptyForm);
  const [editing, setEditing] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [activeTab, setActiveTab] = useState<'basic'|'pricing'|'variants'|'details'|'seo'>('basic');
  const [q, setQ] = useState('');
  const [filterCat, setFilterCat] = useState('');
  const [missingImages, setMissingImages] = useState(false);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [uploadingVariantIdx, setUploadingVariantIdx] = useState<number|null>(null);
  const [variantUploadTarget, setVariantUploadTarget] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [productOrderCat, setProductOrderCat] = useState('');
  const [productOrderList, setProductOrderList] = useState<Product[]>([]);
  const [showProductOrder, setShowProductOrder] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const dragIdx = useRef<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const variantFileRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  async function load() {
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    if (products.length === 0) setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), limit: '20', status: 'all' });
      if (q) params.set('q', q);
      if (filterCat) params.set('category', filterCat);
      if (missingImages) params.set('missingImages', 'true');
      const res = await fetch(`${API}/products?${params}`, { headers: { Authorization: `Bearer ${token()}` }, signal: controller.signal });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setProducts(data.items || []);
      const nextTotal = data.total || 0;
      setTotal(nextTotal);
      const lastPage = Math.max(1, Math.ceil(nextTotal / 20));
      if (page > lastPage) changePage(lastPage);
    } catch (err: any) {
      if (err.name === 'AbortError') return;
    } finally {
      setLoading(false);
    }
  }

  function changePage(nextPage: number) {
    const safePage = Math.max(1, nextPage);
    setPage(safePage);
    const url = new URL(window.location.href);
    url.searchParams.set('page', String(safePage));
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  }

  useEffect(() => { load(); }, [page, q, filterCat, missingImages]);
  useEffect(() => {
    fetch(`${API}/categories`).then(r => r.json()).then(d => setCats(Array.isArray(d) ? d : []));
    fetch(`${API}/brands`).then(r => r.json()).then(d => setBrands(Array.isArray(d) ? d : []));
  }, []);

  function autoSlug(name: string) {
    return name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
  }

  async function createCategory(name: string, parentId?: string) {
    const res = await fetch(`${API}/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
      body: JSON.stringify({ name, slug: autoSlug(name), parent: parentId || null })
    });
    if (!res.ok) { void showAlert('Failed to create category', 'Could not create category'); return null; }
    const newCat = await res.json();
    setCats(prev => [...prev, newCat]);
    return newCat;
  }

  async function createBrand(name: string) {
    const res = await fetch(`${API}/brands`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
      body: JSON.stringify({ name, slug: autoSlug(name) })
    });
    if (!res.ok) { void showAlert('Failed to create brand', 'Could not create brand'); return null; }
    const newBrand = await res.json();
    setBrands(prev => [...prev, newBrand]);
    return newBrand;
  }

  async function uploadVariantImage(file: File, idx: number) {
    setUploadingVariantIdx(idx);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`${API}/uploads?folder=products`, { method: 'POST', headers: { Authorization: `Bearer ${token()}` }, body: fd });
      if (!res.ok) throw new Error('Could not upload variant image.');
      const data = await res.json();
      if (!data.url) throw new Error('The upload did not return an image URL.');
      setForm((f: any) => {
        const variants = [...f.variants];
        variants[idx] = { ...variants[idx], image: data.url };
        return { ...f, variants };
      });
    } catch (err) {
      void showAlert(err instanceof Error ? err.message : 'Could not upload variant image.', 'Image upload failed');
    } finally {
      setUploadingVariantIdx(null);
      setVariantUploadTarget(null);
    }
  }

  async function openProductOrder(catId: string) {
    setProductOrderCat(catId);
    try {
      const [productsRes, orderRes] = await Promise.all([
        fetch(`${API}/products?category=${catId}&limit=1000`, { headers: { Authorization: `Bearer ${token()}` } }),
        fetch(`${API}/categories/product-order/${catId}`, { headers: { Authorization: `Bearer ${token()}` } }),
      ]);
      if (!productsRes.ok || !orderRes.ok) throw new Error('Could not load product order.');
      const prods = await productsRes.json();
      const orderIds: string[] = await orderRes.json();
      const items: Product[] = prods.items || [];
      if (orderIds.length) {
        items.sort((a, b) => {
          const ai = orderIds.indexOf(a._id), bi = orderIds.indexOf(b._id);
          if (ai === -1 && bi === -1) return 0;
          if (ai === -1) return 1;
          if (bi === -1) return -1;
          return ai - bi;
        });
      }
      setProductOrderList(items);
      setShowProductOrder(true);
    } catch (err) {
      void showAlert(err instanceof Error ? err.message : 'Could not load product order.', 'Order unavailable');
    }
  }

  async function saveProductOrder() {
    setSavingOrder(true);
    try {
      const res = await fetch(`${API}/categories/product-order/${productOrderCat}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ productIds: productOrderList.map(p => p._id) }),
      });
      if (!res.ok) throw new Error('Could not save product order.');
      setShowProductOrder(false);
    } catch (err) {
      void showAlert(err instanceof Error ? err.message : 'Could not save product order.', 'Save failed');
    } finally {
      setSavingOrder(false);
    }
  }

  function onDragStart(i: number) { dragIdx.current = i; }
  function onDragOver(e: React.DragEvent, i: number) {
    e.preventDefault();
    if (dragIdx.current === null || dragIdx.current === i) return;
    setProductOrderList(prev => {
      const next = [...prev];
      const [moved] = next.splice(dragIdx.current!, 1);
      next.splice(i, 0, moved);
      dragIdx.current = i;
      return next;
    });
  }


  async function uploadFiles(files: FileList) {
    const arr = Array.from(files);
    setUploadingCount(c => c + arr.length);
    await Promise.all(arr.map(async file => {
      try {
        const fd = new FormData();
        fd.append('file', file);
        const res = await fetch(`${API}/uploads?folder=products`, { method: 'POST', headers: { Authorization: `Bearer ${token()}` }, body: fd });
        const data = await res.json();
        if (data.url) setForm((f: any) => ({ ...f, images: [...f.images, { url: data.url, alt: f.name }] }));
      } finally {
        setUploadingCount(c => c - 1);
      }
    }));
    if (fileRef.current) fileRef.current.value = '';
  }

  function removeImage(idx: number) {
    setForm((f: any) => ({ ...f, images: f.images.filter((_: any, i: number) => i !== idx) }));
  }

  async function openEdit(p: Product) {
    const full = await fetch(`${API}/products/${p._id}`, { headers: { Authorization: `Bearer ${token()}` } }).then(r => r.json());
    setForm({
      name: full.name || '', sku: full.sku || '', slug: full.slug || '',
      mrp: String(full.mrp || ''), sellingPrice: String(full.sellingPrice || ''),
      costPrice: String(full.costPrice || ''), gst: String(full.gst || '0'),
      stock: String(full.stock || '0'), minStock: String(full.minStock || '0'),
      category: full.category?._id || full.category || '',
      subCategory: full.subCategory?._id || full.subCategory || '',
      brand: full.brand?._id || full.brand || '',
      description: full.description || '', shortDescription: full.shortDescription || '',
      status: full.status || 'active',
      isFeatured: !!full.isFeatured, isNewArrival: !!full.isNewArrival,
      isBestSeller: !!full.isBestSeller, isTrending: !!full.isTrending,
      tags: (full.tags || []).join(', '),
      weight: String(full.weight || ''), warranty: full.warranty || '',
      returnPolicy: full.returnPolicy || '',
      metaTitle: full.metaTitle || '', metaDescription: full.metaDescription || '',
      images: full.images || [],
      variants: (full.variants || []).map((v: any) => ({
        label: v.label || '', mrp: String(v.mrp || ''), sellingPrice: String(v.sellingPrice || v.price || ''),
        stock: String(v.stock || '0'), sku: v.sku || '', image: v.image || '',
      })),
    });
    setActiveTab('basic');
    setEditing(p._id);
    setShowForm(true);
  }

  async function save() {
    setSaving(true);
    try {
      const url = editing ? `${API}/products/${editing}` : `${API}/products`;
      const body: any = {
        ...form,
        mrp: Number(form.mrp), sellingPrice: Number(form.sellingPrice),
        costPrice: form.costPrice ? Number(form.costPrice) : undefined,
        gst: Number(form.gst), stock: Number(form.stock), minStock: Number(form.minStock),
        weight: form.weight ? String(form.weight) : undefined,
        category: form.category || undefined, subCategory: form.subCategory || undefined, brand: form.brand || undefined,
        tags: form.tags ? form.tags.split(',').map((t: string) => t.trim()).filter(Boolean) : [],
        variants: (form.variants as Variant[]).filter(v => v.label || v.sku).map(v => ({
          label: v.label, sku: v.sku || v.label,
          mrp: Number(v.mrp) || 0, sellingPrice: Number(v.sellingPrice) || 0,
          price: Number(v.sellingPrice) || 0,
          stock: Number(v.stock) || 0,
          image: v.image || undefined,
          attributes: {},
        })),
      };
      const res = await fetch(url, {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const e = await res.json();
        if (e.details && Array.isArray(e.details)) {
          const msgs = e.details.map((d: any) => `• ${d.field}: ${d.message}`).join('\n');
          void showAlert(`Please fix the following errors:\n\n${msgs}`, 'Check product details');
        } else {
          void showAlert(e.error || 'Failed to save product', 'Could not save product');
        }
        return;
      }
      setForm(emptyForm); setEditing(null); setShowForm(false); load();
    } finally {
      setSaving(false);
    }
  }

  async function del(id: string) {
    if (!await showConfirm('Delete product?', 'Delete product?')) return;
    await fetch(`${API}/products/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token()}` } });
    load();
  }

  async function toggleStatus(product: Product) {
    if (statusUpdating.has(product._id)) return;
    const nextStatus = product.status === 'active' ? 'inactive' : 'active';
    const previousStatus = product.status;

    setStatusUpdating(prev => new Set(prev).add(product._id));
    setProducts(prev => prev.map(p => p._id === product._id ? { ...p, status: nextStatus } : p));

    try {
      const res = await fetch(`${API}/products/${product._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) throw new Error();
    } catch {
      setProducts(prev => prev.map(p => p._id === product._id ? { ...p, status: previousStatus } : p));
      void showAlert('Could not update product status.', 'Status update failed');
    } finally {
      setStatusUpdating(prev => {
        const next = new Set(prev);
        next.delete(product._id);
        return next;
      });
    }
  }


  async function handleExport() {
    setLoading(true);
    try {
      const res = await fetch(`${API}/products?limit=1000&status=all`, { 
        headers: { Authorization: `Bearer ${token()}` }
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      exportToCSV('products_export', data.items || []);
    } catch {
      void showAlert('Failed to export products', 'Export failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-800">Products</h1>
        <div className="flex gap-2">
          <button onClick={handleExport} className="bg-white border border-gray-200 text-gray-700 px-4 py-2 rounded-lg text-sm hover:bg-gray-50 flex items-center gap-2">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
            Export CSV
          </button>
          <button onClick={() => { setShowForm(true); setEditing(null); setForm(emptyForm); setActiveTab('basic'); }}
            className="bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-indigo-700">+ Add Product</button>
        </div>
      </div>

      <div className="flex flex-wrap gap-3 mb-4 items-center">
        <input placeholder="Search products..." value={q} onChange={e => { setQ(e.target.value); changePage(1); }}
          className="border rounded-lg px-3 py-2 text-sm w-full max-w-xs" />
        <select value={filterCat} onChange={e => { setFilterCat(e.target.value); changePage(1); }} className="border rounded-lg px-3 py-2 text-sm">
          <option value="">All Categories</option>
          {cats.filter(c => !c.parent).map(c => <option key={c._id} value={c._id}>{c.name}</option>)}
        </select>
        {filterCat && (
          <button onClick={() => openProductOrder(filterCat)} className="border border-indigo-200 bg-indigo-50 text-indigo-700 px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" /></svg>
            Set Product Order
          </button>
        )}
        <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer ml-auto">
          <input type="checkbox" checked={missingImages} onChange={e => { setMissingImages(e.target.checked); changePage(1); }} className="w-4 h-4 accent-indigo-600" />
          Missing Images Only
        </label>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/50">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-5xl max-h-[95vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <h2 className="font-bold text-gray-800 text-lg">{editing ? 'Edit' : 'New'} Product</h2>
              <button onClick={() => setShowForm(false)} className="text-gray-400 hover:text-gray-600 text-2xl leading-none">&times;</button>
            </div>
            
            <div className="p-6 overflow-y-auto">
              {/* Images */}
              <div className="mb-5">
            <label className="block text-xs font-medium text-gray-500 mb-1">Product Images</label>
            <p className="text-[11px] text-gray-400 mb-2 flex items-center gap-1.5">
              <svg className="w-3.5 h-3.5 shrink-0 text-indigo-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              Recommended: 1:1 ratio, 800&times;800px, max 2MB, white background
            </p>
            <div className="flex flex-wrap gap-3 mb-3">
              {form.images.map((img: any, i: number) => (
                <div key={i} className="relative w-20 h-20 rounded-lg overflow-hidden border border-gray-200 group">
                  <img src={img.url} alt={img.alt} className="w-full h-full object-cover" />
                  <button onClick={() => removeImage(i)}
                    className="absolute inset-0 bg-black/50 text-white text-lg opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">×</button>
                </div>
              ))}
              <button onClick={() => fileRef.current?.click()}
                className="w-20 h-20 border-2 border-dashed border-gray-300 rounded-lg flex flex-col items-center justify-center text-gray-400 hover:border-indigo-400 hover:text-indigo-500 transition-colors text-xs gap-1">
                {uploadingCount > 0 ? <><span className="animate-spin text-lg">⟳</span><span>{uploadingCount} left</span></> : <><span className="text-2xl leading-none">+</span><span>Upload</span></>}
              </button>
            </div>
            <input ref={fileRef} type="file" accept="image/*" multiple className="hidden"
              onChange={e => e.target.files?.length && uploadFiles(e.target.files)} />
            <p className="text-xs text-gray-400">Or add image URL directly:</p>
            <div className="flex gap-2 mt-1">
              <input placeholder="https://..." className={inp + " flex-1"}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    const val = (e.target as HTMLInputElement).value.trim();
                    if (val) { setForm((f: any) => ({ ...f, images: [...f.images, { url: val, alt: f.name }] })); (e.target as HTMLInputElement).value = ''; }
                  }
                }} />
              <span className="text-xs text-gray-400 self-center">Press Enter</span>
            </div>
          </div>

          <div className="sticky top-0 z-10 -mx-6 px-6 bg-white border-b border-gray-100 mb-5">
            <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Product sections">
              {([
                ['basic', 'Basic Info'],
                ['pricing', 'Pricing & Inventory'],
                ['variants', 'Variants'],
                ['details', 'Details & Specs'],
                ['seo', 'SEO'],
              ] as const).map(([key, label]) => (
                <button key={key} type="button" role="tab" aria-selected={activeTab === key}
                  onClick={() => setActiveTab(key)}
                  className={`shrink-0 px-3 py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === key ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Basic Information */}
          <div className={`mb-6 ${activeTab === 'basic' ? '' : 'hidden'}`}>
            <h3 className="text-sm font-semibold text-gray-700 mb-3 border-b border-gray-100 pb-2">Basic Information</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <F label="Product Name *">
                <input className={inp} value={form.name}
                  onChange={e => setForm((f: any) => ({ ...f, name: e.target.value, slug: autoSlug(e.target.value) }))} />
              </F>
              <F label="Slug *">
                <input className={inp} value={form.slug} onChange={e => setForm((f: any) => ({ ...f, slug: e.target.value }))} />
              </F>
              <F label="SKU *">
                <input className={inp} value={form.sku} onChange={e => setForm((f: any) => ({ ...f, sku: e.target.value }))} />
              </F>
              <F label="Status">
                <select className={inp} value={form.status} onChange={e => setForm((f: any) => ({ ...f, status: e.target.value }))}>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="draft">Draft</option>
                </select>
              </F>
              <F label="Category">
                <CreatableSelect 
                  options={cats.filter(c => !c.parent)} 
                  value={form.category} 
                  onChange={(val: string) => setForm((f: any) => ({ ...f, category: val, subCategory: '' }))} 
                  placeholder="Select or type..." 
                  onAdd={(name: string) => createCategory(name)} 
                />
              </F>
              <F label="Sub Category">
                <CreatableSelect 
                  options={cats.filter(c => c.parent === form.category || (c.parent as any)?._id === form.category)} 
                  value={form.subCategory} 
                  onChange={(val: string) => setForm((f: any) => ({ ...f, subCategory: val }))} 
                  placeholder="Select or type..." 
                  disabled={!form.category}
                  onAdd={(name: string) => createCategory(name, form.category)} 
                />
              </F>
              <F label="Brand">
                <CreatableSelect 
                  options={brands} 
                  value={form.brand} 
                  onChange={(val: string) => setForm((f: any) => ({ ...f, brand: val }))} 
                  placeholder="Select or type..." 
                  onAdd={(name: string) => createBrand(name)} 
                />
              </F>
            </div>
          </div>

          {/* Pricing & Inventory */}
          <div className={`mb-6 ${activeTab === 'pricing' ? '' : 'hidden'}`}>
            <h3 className="text-sm font-semibold text-gray-700 mb-3 border-b border-gray-100 pb-2">Pricing & Inventory</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              <F label="MRP (₹) *">
                <input type="number" className={inp} value={form.mrp} onChange={e => setForm((f: any) => ({ ...f, mrp: e.target.value }))} />
              </F>
              <F label="Selling Price (₹) *">
                <input type="number" className={inp} value={form.sellingPrice} onChange={e => setForm((f: any) => ({ ...f, sellingPrice: e.target.value }))} />
              </F>
              <F label="Cost Price (₹)">
                <input type="number" className={inp} value={form.costPrice} onChange={e => setForm((f: any) => ({ ...f, costPrice: e.target.value }))} />
              </F>
              <F label="GST (%)">
                <input type="number" className={inp} value={form.gst} onChange={e => setForm((f: any) => ({ ...f, gst: e.target.value }))} />
              </F>
              <F label="Stock">
                <input type="number" className={inp} value={form.stock} onChange={e => setForm((f: any) => ({ ...f, stock: e.target.value }))} />
              </F>
              <F label="Min Stock Alert">
                <input type="number" className={inp} value={form.minStock} onChange={e => setForm((f: any) => ({ ...f, minStock: e.target.value }))} />
              </F>
            </div>
            <div className="flex flex-wrap gap-5 mt-5">
              {([['isFeatured', 'Featured'], ['isNewArrival', 'New Arrival'], ['isBestSeller', 'Best Seller'], ['isTrending', 'Trending']] as const).map(([k, label]) => (
                <label key={k} className="flex items-center gap-2 cursor-pointer text-sm text-gray-700">
                  <input type="checkbox" checked={form[k]} onChange={e => setForm((f: any) => ({ ...f, [k]: e.target.checked }))}
                    className="w-4 h-4 accent-indigo-600" />
                  {label}
                </label>
              ))}
            </div>
          </div>

          {/* Variants */}
          <div className={`mb-6 ${activeTab === 'variants' ? '' : 'hidden'}`}>
            <div className="flex items-center justify-between mb-3 border-b border-gray-100 pb-2">
              <div>
                <h3 className="text-sm font-semibold text-gray-700">Product Variants</h3>
                <p className="text-xs text-gray-400 mt-1">Add size, volume, or other purchasable options.</p>
              </div>
              <button type="button" onClick={() => setForm((f: any) => ({ ...f, variants: [...f.variants, emptyVariant()] }))}
                className="px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-sm font-medium">+ Add Variant</button>
            </div>
            {form.variants.length === 0 ? (
              <div className="rounded-lg border border-dashed border-gray-200 p-8 text-center text-sm text-gray-400">
                No variants added. Add a variant such as 500ml or 1Ltr.
              </div>
            ) : (
              <div className="space-y-4">
                {form.variants.map((variant: Variant, i: number) => (
                  <div key={i} className="rounded-xl border border-gray-200 p-4">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-sm font-semibold text-gray-700">Variant {i + 1}</span>
                      <button type="button" onClick={() => setForm((f: any) => ({ ...f, variants: f.variants.filter((_: Variant, idx: number) => idx !== i) }))}
                        className="text-xs text-red-500 hover:text-red-700">Remove</button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <F label="Label *">
                        <input className={inp} value={variant.label} placeholder="e.g. 500ml"
                          onChange={e => setForm((f: any) => ({ ...f, variants: f.variants.map((v: Variant, idx: number) => idx === i ? { ...v, label: e.target.value } : v) }))} />
                      </F>
                      <F label="SKU">
                        <input className={inp} value={variant.sku}
                          onChange={e => setForm((f: any) => ({ ...f, variants: f.variants.map((v: Variant, idx: number) => idx === i ? { ...v, sku: e.target.value } : v) }))} />
                      </F>
                      <F label="MRP (₹)">
                        <input type="number" min="0" className={inp} value={variant.mrp}
                          onChange={e => setForm((f: any) => ({ ...f, variants: f.variants.map((v: Variant, idx: number) => idx === i ? { ...v, mrp: e.target.value } : v) }))} />
                      </F>
                      <F label="Selling Price (₹)">
                        <input type="number" min="0" className={inp} value={variant.sellingPrice}
                          onChange={e => setForm((f: any) => ({ ...f, variants: f.variants.map((v: Variant, idx: number) => idx === i ? { ...v, sellingPrice: e.target.value } : v) }))} />
                      </F>
                      <F label="Stock">
                        <input type="number" min="0" className={inp} value={variant.stock}
                          onChange={e => setForm((f: any) => ({ ...f, variants: f.variants.map((v: Variant, idx: number) => idx === i ? { ...v, stock: e.target.value } : v) }))} />
                      </F>
                      <div className="col-span-2 flex items-end gap-3">
                        {variant.image && <img src={variant.image} alt={`${variant.label || 'Variant'} image`} className="w-12 h-12 rounded-lg object-cover border border-gray-200" />}
                        <button type="button" onClick={() => { setVariantUploadTarget(i); variantFileRef.current?.click(); }}
                          disabled={uploadingVariantIdx === i}
                          className="border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                          {uploadingVariantIdx === i ? 'Uploading...' : variant.image ? 'Change image' : 'Upload image'}
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <input ref={variantFileRef} type="file" accept="image/*" className="hidden"
              onChange={e => {
                const file = e.target.files?.[0];
                if (file && variantUploadTarget !== null) void uploadVariantImage(file, variantUploadTarget);
                e.currentTarget.value = '';
              }} />
          </div>

          {/* Details & Specs */}
          <div className={`mb-6 ${activeTab === 'details' ? '' : 'hidden'}`}>
            <h3 className="text-sm font-semibold text-gray-700 mb-3 border-b border-gray-100 pb-2">Details & Specs</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <F label="Weight">
                <input type="text" className={inp} value={form.weight} onChange={e => setForm((f: any) => ({ ...f, weight: e.target.value }))} placeholder="e.g. 500g or 1.5kg" />
              </F>
              <F label="Tags (comma separated)">
                <input className={inp} value={form.tags} onChange={e => setForm((f: any) => ({ ...f, tags: e.target.value }))} placeholder="tag1, tag2, tag3" />
              </F>
              <F label="Warranty">
                <input className={inp} value={form.warranty} onChange={e => setForm((f: any) => ({ ...f, warranty: e.target.value }))} placeholder="e.g. 1 Year Manufacturer Warranty" />
              </F>
              <F label="Return Policy">
                <input className={inp} value={form.returnPolicy} onChange={e => setForm((f: any) => ({ ...f, returnPolicy: e.target.value }))} placeholder="e.g. 7-day easy returns" />
              </F>
              <div className="col-span-1 sm:col-span-2">
                <F label="Short Description">
                  <textarea className={inp} rows={2} value={form.shortDescription} onChange={e => setForm((f: any) => ({ ...f, shortDescription: e.target.value }))} />
                </F>
              </div>
              <div className="col-span-1 sm:col-span-2">
                <F label="Description">
                  <textarea className={inp} rows={4} value={form.description} onChange={e => setForm((f: any) => ({ ...f, description: e.target.value }))} />
                </F>
              </div>
            </div>
          </div>

          {/* SEO */}
          <div className={`mb-2 ${activeTab === 'seo' ? '' : 'hidden'}`}>
            <h3 className="text-sm font-semibold text-gray-700 mb-3 border-b border-gray-100 pb-2">SEO Meta</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <F label="Meta Title">
                <input className={inp} value={form.metaTitle} onChange={e => setForm((f: any) => ({ ...f, metaTitle: e.target.value }))} />
              </F>
              <F label="Meta Description">
                <input className={inp} value={form.metaDescription} onChange={e => setForm((f: any) => ({ ...f, metaDescription: e.target.value }))} />
              </F>
            </div>
          </div>

            </div>
            
            <div className="flex gap-3 px-6 py-4 bg-gray-50 border-t border-gray-200 shrink-0">
              <button onClick={save} disabled={saving}
                className="bg-indigo-600 text-white px-6 py-2.5 rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50">
                {saving ? 'Saving...' : 'Save Product'}
              </button>
              <button onClick={() => setShowForm(false)} className="border border-gray-300 bg-white px-6 py-2.5 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50">Cancel</button>
            </div>
          </div>
        </div>
      )}

      {showProductOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
              <div>
                <h2 className="font-bold text-gray-800">Product Order</h2>
                <p className="text-xs text-gray-500 mt-1">
                  Drag products to set their display order in {cats.find(c => c._id === productOrderCat)?.name || 'this category'}.
                </p>
              </div>
              <button onClick={() => setShowProductOrder(false)} aria-label="Close product order" className="text-gray-400 hover:text-gray-600 text-2xl leading-none">&times;</button>
            </div>
            <div className="p-4 overflow-y-auto">
              {productOrderList.length ? (
                <ol className="space-y-2">
                  {productOrderList.map((product, i) => (
                    <li key={product._id} draggable
                      onDragStart={() => onDragStart(i)}
                      onDragOver={e => onDragOver(e, i)}
                      onDragEnd={() => { dragIdx.current = null; }}
                      className="flex items-center gap-3 rounded-lg border border-gray-200 bg-white px-3 py-2.5 cursor-grab active:cursor-grabbing">
                      <span className="text-gray-400" aria-hidden="true">⠿</span>
                      <span className="w-6 text-xs text-gray-400">{i + 1}</span>
                      {product.images?.[0]?.url
                        ? <img src={product.images[0].url} alt="" className="w-10 h-10 rounded-md object-cover" />
                        : <div className="w-10 h-10 rounded-md bg-gray-100" />}
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-800">{product.name}</span>
                      <span className="text-xs text-gray-500">₹{product.sellingPrice}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="py-8 text-center text-sm text-gray-400">No products in this category.</p>
              )}
            </div>
            <div className="flex justify-end gap-2 px-5 py-4 bg-gray-50 border-t border-gray-100">
              <button onClick={() => setShowProductOrder(false)} className="px-4 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-700">Cancel</button>
              <button onClick={saveProductOrder} disabled={savingOrder}
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50">
                {savingOrder ? 'Saving...' : 'Save Order'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl shadow overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-gray-600 whitespace-nowrap">
              <tr>
                <th className="px-4 py-3 text-left">Image</th>
                <th className="px-4 py-3 text-left">Name</th>
                <th className="px-4 py-3 text-left">Variants</th>
                <th className="px-4 py-3 text-left">SKU</th>
                <th className="px-4 py-3 text-left">Category</th>
                <th className="px-4 py-3 text-left">MRP</th>
                <th className="px-4 py-3 text-left">Price</th>
                <th className="px-4 py-3 text-left">Stock</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y whitespace-nowrap">
              {products.map(p => (
              <tr key={p._id} className="hover:bg-gray-50">
                <td className="px-4 py-3">
                  {p.images?.[0]?.url
                    ? <img src={p.images[0].url} alt={p.name} className="w-10 h-10 rounded-lg object-cover" />
                    : <div className="w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center text-gray-300 text-lg">📦</div>}
                </td>
                <td className="px-4 py-3 font-medium">{p.name}</td>
                <td className="px-4 py-3">
                  {!!p.variants?.length && (
                    <span className="inline-flex rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                      {p.variants.length} {p.variants.length === 1 ? 'variant' : 'variants'}
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-gray-500">{p.sku}</td>
                <td className="px-4 py-3 text-gray-500">
                  {p.category?.name || '—'}
                  {p.subCategory?.name && <span className="text-gray-400 ml-1">/ {p.subCategory.name}</span>}
                </td>
                <td className="px-4 py-3">₹{p.mrp}</td>
                <td className="px-4 py-3 text-green-600 font-medium">₹{p.sellingPrice}</td>
                <td className="px-4 py-3">
                  {(() => {
                    const stock = p.variants?.length
                      ? p.variants.reduce((sum, variant) => sum + Number(variant.stock || 0), 0)
                      : p.stock;
                    return <span className={stock === 0 ? 'text-red-500' : stock < 10 ? 'text-yellow-500' : 'text-gray-700'}>{stock}</span>;
                  })()}
                </td>
                <td className="px-4 py-3">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={p.status === 'active'}
                    aria-label={`${p.name} is ${p.status}. Toggle status`}
                    disabled={statusUpdating.has(p._id)}
                    onClick={() => toggleStatus(p)}
                    className="inline-flex items-center gap-2 disabled:opacity-60"
                  >
                    <span className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors ${p.status === 'active' ? 'bg-green-500' : 'bg-gray-300'}`}>
                      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${p.status === 'active' ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
                    </span>
                    <span className={`text-xs font-medium ${p.status === 'active' ? 'text-green-700' : 'text-gray-600'}`}>
                      {p.status === 'active' ? 'Active' : p.status === 'inactive' ? 'Inactive' : 'Draft'}
                    </span>
                  </button>
                </td>
                <td className="px-4 py-3">
                  <div className="flex gap-3 justify-end">
                    <button onClick={() => openEdit(p)} className="text-indigo-600 hover:underline text-xs">Edit</button>
                    <button onClick={() => del(p._id)} className="text-red-500 hover:underline text-xs">Delete</button>
                  </div>
                </td>
              </tr>
            ))}
              {products.length === 0 && <tr><td colSpan={10} className="px-4 py-8 text-center text-gray-400">No products yet</td></tr>}
            </tbody>
          </table>
        </div>
        {total > 20 && (
          <div className="flex justify-between items-center px-4 py-3 border-t text-sm text-gray-600">
            <span>Page {page} of {Math.ceil(total / 20)} · {total} total</span>
            <div className="flex gap-2">
              <button disabled={page === 1} onClick={() => changePage(page - 1)} className="px-3 py-1 border rounded disabled:opacity-40">Prev</button>
              <button disabled={page * 20 >= total} onClick={() => changePage(page + 1)} className="px-3 py-1 border rounded disabled:opacity-40">Next</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}


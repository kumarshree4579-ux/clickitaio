'use client';
import { useEffect, useState, useCallback } from 'react';
import { showAlert } from '@ecom/shared/dialog';
import { apiFetch } from '../../../lib/apiFetch';
import { exportToCSV } from '../../../lib/exportCsv';

interface VariantStock {
  label?: string;
  sku?: string;
  stock?: number;
}

interface Product {
  _id: string;
  name: string;
  sku: string;
  stock: number;
  minStock: number;
  status: string;
  variants?: VariantStock[];
}

interface Movement {
  _id: string;
  type: string;
  qty: number;
  before: number;
  after: number;
  note?: string;
  reference?: string;
  createdAt: string;
}

function getEffectiveStock(product: Product): number {
  if (product.variants && product.variants.length > 0) {
    return product.variants.reduce((sum, v) => sum + Number(v.stock || 0), 0);
  }
  return Number(product.stock || 0);
}

function hasLowStock(product: Product): boolean {
  if (product.variants && product.variants.length > 0) {
    return (
      getEffectiveStock(product) <= product.minStock ||
      product.variants.some(v => Number(v.stock || 0) <= product.minStock)
    );
  }
  return Number(product.stock || 0) <= product.minStock;
}

export default function InventoryPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loadError, setLoadError] = useState('');
  const [selected, setSelected] = useState<Product | null>(null);
  const [selectedVariantSku, setSelectedVariantSku] = useState('');
  const [movements, setMovements] = useState<Movement[]>([]);
  const [adjQty, setAdjQty] = useState('');
  const [adjNote, setAdjNote] = useState('');
  const [adjType, setAdjType] = useState('adjustment');
  const [tab, setTab] = useState<'all' | 'low'>('all');
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const url = tab === 'low' ? '/inventory/low-stock' : '/inventory';
      const res = await apiFetch(url);
      const data = (await res.json().catch(() => ({}))) as Product[] | { error?: string };
      if (!res.ok) {
        throw new Error(!Array.isArray(data) && data.error ? data.error : 'Could not load inventory.');
      }
      setProducts(Array.isArray(data) ? data : []);
      setLoadError('');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load inventory.');
    }
  }, [tab]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function openProduct(p: Product) {
    setSelected(p);
    setSelectedVariantSku(p.variants?.[0]?.sku || '');
    setAdjQty('');
    setAdjNote('');
    setAdjType('adjustment');
    try {
      const res = await apiFetch(`/inventory/${p._id}/movements`);
      const data = (await res.json().catch(() => [])) as Movement[];
      setMovements(res.ok && Array.isArray(data) ? data : []);
    } catch {
      setMovements([]);
    }
  }

  async function adjust() {
    if (!selected || !adjQty) return;
    const parsedQty = Number(adjQty);
    if (!Number.isInteger(parsedQty) || parsedQty === 0) {
      void showAlert('Enter a non-zero whole number for quantity adjustment.', 'Invalid quantity');
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch(`/inventory/${selected._id}/adjust`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          qty: parsedQty,
          note: adjNote,
          type: adjType,
          ...(selectedVariantSku ? { variantSku: selectedVariantSku } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        product?: Product;
        movement?: Movement;
        error?: string;
      };
      if (!res.ok || !data.product) {
        void showAlert(data.error || 'Could not update inventory', 'Could not update inventory');
        return;
      }
      setSelected(data.product);
      if (data.movement) {
        setMovements(m => [data.movement!, ...m]);
      }
      setAdjQty('');
      setAdjNote('');
      await load();
    } finally {
      setSaving(false);
    }
  }

  const TYPE_COLOR: Record<string, string> = {
    purchase: 'text-green-600',
    sale: 'text-red-500',
    adjustment: 'text-blue-600',
    return: 'text-yellow-600',
    transfer: 'text-purple-600',
  };
  const query = search.trim().toLowerCase();
  const filteredProducts = products.filter(
    product =>
      !query ||
      product.name.toLowerCase().includes(query) ||
      (product.sku || '').toLowerCase().includes(query) ||
      (product.variants || []).some(v => (v.sku || '').toLowerCase().includes(query)),
  );

  const selectedCurrentStock = selected
    ? selectedVariantSku
      ? Number(selected.variants?.find(v => v.sku === selectedVariantSku)?.stock || 0)
      : selected.stock
    : 0;

  return (
    <div className="flex flex-col lg:flex-row gap-6 h-full">
      {/* Left: product list */}
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h1 className="text-2xl font-bold text-gray-800">Inventory</h1>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => exportToCSV('inventory_export', products)}
              className="bg-white border border-gray-200 text-gray-700 px-3 py-1.5 rounded-lg text-sm font-medium hover:bg-gray-50 flex items-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
              Export
            </button>
            {(['all', 'low'] as const).map(t => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium ${tab === t ? 'bg-blue-600 text-white' : 'border hover:bg-gray-50'}`}
              >
                {t === 'all' ? 'All Stock' : '⚠️ Low Stock'}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-4">
          <input
            type="search"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by product name or SKU..."
            aria-label="Search inventory by product name or SKU"
            className="w-full max-w-sm border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
          />
        </div>

        {loadError && (
          <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {loadError}
          </div>
        )}

        <div className="bg-white rounded-xl shadow overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  <th className="px-4 py-3 text-left">Product</th>
                  <th className="px-4 py-3 text-left">SKU</th>
                  <th className="px-4 py-3 text-center">Stock</th>
                  <th className="px-4 py-3 text-center">Min Stock</th>
                  <th className="px-4 py-3 text-left">Status</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filteredProducts.map(p => {
                  const effectiveStock = getEffectiveStock(p);
                  const isLow = hasLowStock(p);
                  return (
                    <tr key={p._id} className={`hover:bg-gray-50 ${selected?._id === p._id ? 'bg-blue-50' : ''}`}>
                      <td className="px-4 py-3 font-medium">
                        <div>{p.name}</div>
                        {p.variants && p.variants.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {p.variants.map((v, idx) => (
                              <span key={v.sku || idx} className="rounded bg-gray-100 px-1.5 py-0.5 text-[11px] text-gray-600">
                                {v.label || v.sku}: <strong>{v.stock ?? 0}</strong>
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-gray-500 font-mono text-xs">{p.sku}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`font-bold ${effectiveStock === 0 ? 'text-red-600' : isLow ? 'text-yellow-600' : 'text-gray-800'}`}>
                          {effectiveStock}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center text-gray-500">{p.minStock}</td>
                      <td className="px-4 py-3">
                        {effectiveStock === 0 ? (
                          <span className="px-2 py-0.5 rounded-full text-xs bg-red-100 text-red-700">Out of Stock</span>
                        ) : isLow ? (
                          <span className="px-2 py-0.5 rounded-full text-xs bg-yellow-100 text-yellow-700">Low Stock</span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-700">In Stock</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <button type="button" onClick={() => void openProduct(p)} className="text-blue-600 hover:underline text-xs">
                          Adjust
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredProducts.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-gray-400">
                      {products.length === 0 ? 'No products' : 'No products match your search'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Right: adjustment panel */}
      {selected && (
        <div className="w-full lg:w-80 shrink-0 space-y-4">
          <div className="bg-white rounded-xl shadow p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-gray-800 text-sm">Adjust Stock</h2>
              <button type="button" onClick={() => setSelected(null)} className="text-gray-400 hover:text-gray-600">✕</button>
            </div>
            <p className="text-xs text-gray-500 mb-1">{selected.name}</p>
            <p className="text-2xl font-bold text-gray-800 mb-4">{selectedCurrentStock} units</p>

            <div className="space-y-2">
              {selected.variants && selected.variants.length > 0 && (
                <select
                  value={selectedVariantSku}
                  onChange={e => setSelectedVariantSku(e.target.value)}
                  className="w-full border rounded-lg px-3 py-2 text-sm"
                >
                  {selected.variants.map((v, i) => (
                    <option key={v.sku || i} value={v.sku || ''}>
                      {v.label || v.sku} (stock: {v.stock ?? 0})
                    </option>
                  ))}
                </select>
              )}
              <select value={adjType} onChange={e => setAdjType(e.target.value)} className="w-full border rounded-lg px-3 py-2 text-sm">
                <option value="adjustment">Adjustment</option>
                <option value="purchase">Purchase / Restock</option>
                <option value="return">Customer Return</option>
                <option value="transfer">Transfer</option>
              </select>
              <input
                type="number"
                step="1"
                placeholder="Qty (use - to reduce)"
                value={adjQty}
                onChange={e => setAdjQty(e.target.value)}
                className="w-full border rounded-lg px-3 py-2 text-sm"
              />
              <input
                placeholder="Note (optional)"
                value={adjNote}
                onChange={e => setAdjNote(e.target.value)}
                className="w-full border rounded-lg px-3 py-2 text-sm"
              />
              {adjQty && Number.isInteger(Number(adjQty)) && (
                <p className="text-xs text-gray-500">
                  New stock: <strong>{selectedCurrentStock + Number(adjQty)}</strong>
                </p>
              )}
              <button
                type="button"
                onClick={() => void adjust()}
                disabled={saving || !adjQty}
                className="w-full bg-blue-600 text-white py-2 rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Apply Adjustment'}
              </button>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow p-4">
            <h3 className="font-bold text-gray-800 text-sm mb-3">Movement History</h3>
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {movements.map(m => (
                <div key={m._id} className="text-xs border-b pb-2">
                  <div className="flex justify-between">
                    <span className={`font-medium capitalize ${TYPE_COLOR[m.type] || 'text-gray-600'}`}>{m.type}</span>
                    <span className={m.qty > 0 ? 'text-green-600 font-bold' : 'text-red-500 font-bold'}>
                      {m.qty > 0 ? '+' : ''}
                      {m.qty}
                    </span>
                  </div>
                  <div className="text-gray-400">
                    {m.before} → {m.after} · {new Date(m.createdAt).toLocaleDateString('en-IN')}
                  </div>
                  {m.note && <div className="text-gray-500 italic">{m.note}</div>}
                  {m.reference && <div className="text-gray-400">Ref: {m.reference}</div>}
                </div>
              ))}
              {movements.length === 0 && <p className="text-gray-400 text-center py-4">No movements yet</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

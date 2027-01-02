/* eslint-disable @next/next/no-img-element */
'use client';
import Link from 'next/link';
import { useEffect, useState, Suspense, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'next/navigation';
import { showAlert, showConfirm } from '@ecom/shared/dialog';
import { apiFetch } from '../../../lib/apiFetch';
import { exportToCSV } from '../../../lib/exportCsv';
import type { StoreSettingsData } from '../../../lib/settingsPayload';

const STATUSES = [
  'pending',
  'received',
  'confirmed',
  'accepted',
  'processing',
  'packing',
  'packed',
  'assigned_delivery',
  'shipped',
  'out_for_delivery',
  'delivered',
  'completed',
  'cancelled',
  'returned',
  'refunded',
  'abandoned',
];

const NEXT_STEP: Record<string, string> = {
  pending: 'received',
  received: 'accepted',
  accepted: 'processing',
  confirmed: 'processing',
  processing: 'packing',
  packing: 'packed',
  packed: 'assigned_delivery',
  assigned_delivery: 'out_for_delivery',
  shipped: 'out_for_delivery',
  out_for_delivery: 'completed',
  delivered: 'completed',
};

const STATUS_COLOR: Record<string, string> = {
  pending: 'bg-yellow-100 text-yellow-700',
  received: 'bg-yellow-100 text-yellow-700',
  confirmed: 'bg-blue-100 text-blue-700',
  accepted: 'bg-blue-100 text-blue-700',
  processing: 'bg-purple-100 text-purple-700',
  packing: 'bg-indigo-100 text-indigo-700',
  packed: 'bg-indigo-100 text-indigo-700',
  assigned_delivery: 'bg-orange-100 text-orange-700',
  shipped: 'bg-orange-100 text-orange-700',
  out_for_delivery: 'bg-orange-100 text-orange-700',
  delivered: 'bg-emerald-100 text-emerald-700',
  completed: 'bg-emerald-100 text-emerald-700',
  cancelled: 'bg-red-100 text-red-700',
  returned: 'bg-gray-100 text-gray-600',
  refunded: 'bg-gray-100 text-gray-600',
  abandoned: 'bg-gray-200 text-gray-500',
};

const PAYMENT_METHOD_LABEL: Record<string, string> = {
  razorpay: 'Online payment',
  cod: 'Cash on delivery',
  wallet: 'Wallet',
};

interface ProductVariantOption {
  sku?: string;
  label?: string;
  mrp?: number;
  sellingPrice?: number;
  price?: number;
  stock?: number;
}

interface ProductOption {
  _id: string;
  name: string;
  sku: string;
  sellingPrice: number;
  mrp: number;
  stock: number;
  variants?: ProductVariantOption[];
}

interface SelectableProductItem {
  key: string;
  productId: string;
  variantSku?: string;
  label: string;
  sku: string;
  sellingPrice: number;
  stock: number;
}

interface OrderItem {
  product?: { _id?: string; name?: string; slug?: string } | string;
  name: string;
  sku: string;
  variantSku?: string;
  image?: string;
  price: number;
  mrp?: number;
  qty: number;
}

interface OrderEditChange {
  field: string;
  oldValue: unknown;
  newValue: unknown;
}

interface OrderEditHistoryEntry {
  _id?: string;
  editedBy?: { name?: string; email?: string } | string;
  editedAt: string;
  note?: string;
  changes?: OrderEditChange[];
}

interface OrderStatusHistoryEntry {
  _id?: string;
  status: string;
  at: string;
  note?: string;
  changedBy?: { name?: string; email?: string } | string;
}

interface OrderAddress {
  name?: string;
  phone?: string;
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  pincode?: string;
  country?: string;
}

interface OrderRecord {
  _id: string;
  orderNumber: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  subtotal: number;
  shippingCharge: number;
  discount: number;
  total: number;
  couponCode?: string;
  notes?: string;
  createdAt: string;
  deliveryLocation?: { lat?: number; lng?: number };
  customer?: { _id?: string; name?: string; email?: string; mobile?: string };
  address?: OrderAddress;
  items: OrderItem[];
  editHistory?: OrderEditHistoryEntry[];
  statusHistory?: OrderStatusHistoryEntry[];
}

interface DraftOrderItem {
  key: string;
  productId: string;
  variantSku?: string;
  qty: number;
  name: string;
  sku: string;
  price: number;
}

function getOrderProductId(item: OrderItem): string {
  if (!item.product) return '';
  return typeof item.product === 'string' ? item.product : String(item.product._id || '');
}

function makeItemKey(productId: string, variantSku?: string): string {
  return `${productId}::${variantSku || ''}`;
}

function getResponseError(data: unknown, fallback: string): string {
  if (typeof data === 'object' && data !== null && 'error' in data) {
    const err = (data as { error?: unknown }).error;
    if (typeof err === 'string') return err;
  }
  return fallback;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

function computeShippingPreview(
  subtotal: number,
  settings: Partial<StoreSettingsData> | null,
  deliveryLocation?: { lat?: number; lng?: number },
): number {
  const ddp = settings?.distanceDeliveryPricing;
  if (ddp?.enabled) {
    if (subtotal >= ddp.freeAboveOrderAmount) return 0;
    const flatThreshold = ddp.applyBelowOrderAmount ?? ddp.flatFeeAboveOrderAmount ?? 500;
    if (subtotal >= flatThreshold) return ddp.flatFee;
    if (
      settings?.storeLocation &&
      deliveryLocation?.lat != null &&
      deliveryLocation?.lng != null &&
      Number.isFinite(Number(deliveryLocation.lat)) &&
      Number.isFinite(Number(deliveryLocation.lng))
    ) {
      const R = 6371;
      const dLat = ((Number(deliveryLocation.lat) - settings.storeLocation.lat) * Math.PI) / 180;
      const dLng = ((Number(deliveryLocation.lng) - settings.storeLocation.lng) * Math.PI) / 180;
      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos((settings.storeLocation.lat * Math.PI) / 180) *
          Math.cos((Number(deliveryLocation.lat) * Math.PI) / 180) *
          Math.sin(dLng / 2) ** 2;
      const km = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      const rawFee = Math.round(km * ddp.ratePerKm);
      return Math.min(Math.max(rawFee, ddp.minFee), ddp.maxFee);
    }
    return settings?.deliveryCharge ?? 49;
  }
  const freeAbove = settings?.freeDeliveryAbove ?? 500;
  const charge = settings?.deliveryCharge ?? 49;
  return subtotal >= freeAbove ? 0 : charge;
}

function summarizeEditValue(field: string, value: unknown): string {
  if (field === 'address' && typeof value === 'object' && value !== null) {
    const addr = value as OrderAddress;
    return [addr.name, addr.line1, addr.line2, addr.city, addr.state, addr.pincode].filter(Boolean).join(', ');
  }
  if (field === 'items' && Array.isArray(value)) {
    return (value as Array<{ name?: string; qty?: number }>).map(item => `${item.name} × ${item.qty}`).join(', ');
  }
  if (value === undefined || value === null || value === '') return '—';
  return String(value);
}

function printKotTicket(order: OrderRecord) {
  const popup = window.open('', '_blank', 'width=420,height=640');
  if (!popup) {
    void showAlert('Please allow pop-ups in your browser to print the KOT ticket.', 'Popup blocked');
    return;
  }

  const rows = (order.items || [])
    .map(
      item =>
        `<tr><td style="padding:6px 8px 6px 0;border-bottom:1px dashed #ccc;">${escapeHtml(item.name)}</td><td style="padding:6px 0;text-align:right;font-weight:bold;border-bottom:1px dashed #ccc;">x${escapeHtml(item.qty)}</td></tr>`,
    )
    .join('');

  popup.document.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>KOT - #${escapeHtml(order.orderNumber)}</title>
  <style>
    body { font-family: monospace; max-width: 360px; margin: 16px auto; padding: 12px; color: #111; }
    h1 { text-align: center; font-size: 18px; border-bottom: 2px solid #111; padding-bottom: 8px; margin: 0 0 12px; }
    table { width: 100%; border-collapse: collapse; margin: 12px 0; }
    th { text-align: left; border-bottom: 1px solid #111; padding-bottom: 4px; }
    th:last-child { text-align: right; }
  </style>
</head>
<body>
  <h1>KOT TICKET</h1>
  <div><strong>Order:</strong> #${escapeHtml(order.orderNumber)}</div>
  <div><strong>Date:</strong> ${escapeHtml(new Date(order.createdAt).toLocaleString('en-IN'))}</div>
  <table>
    <thead><tr><th>Item</th><th>Qty</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div><strong>Notes:</strong> ${escapeHtml(order.notes || 'None')}</div>
  <script>window.onload = function () { window.print(); };</script>
</body>
</html>`);
  popup.document.close();
}

function OrderEditForm({
  order,
  onSaved,
  onCancel,
}: {
  order: OrderRecord;
  onSaved: (order: OrderRecord) => void;
  onCancel: () => void;
}) {
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [storeSettings, setStoreSettings] = useState<Partial<StoreSettingsData> | null>(null);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productsError, setProductsError] = useState('');
  const [items, setItems] = useState<DraftOrderItem[]>(() =>
    order.items.map(item => {
      const productId = getOrderProductId(item);
      return {
        key: makeItemKey(productId, item.variantSku),
        productId,
        variantSku: item.variantSku,
        qty: item.qty,
        name: item.name,
        sku: item.sku,
        price: item.price,
      };
    }),
  );
  const [address, setAddress] = useState({
    name: order.address?.name || '',
    phone: order.address?.phone || '',
    line1: order.address?.line1 || '',
    line2: order.address?.line2 || '',
    city: order.address?.city || '',
    state: order.address?.state || '',
    pincode: order.address?.pincode || '',
    country: order.address?.country || 'India',
  });
  const [notes, setNotes] = useState(order.notes || '');
  const [optionToAdd, setOptionToAdd] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void Promise.all([
      apiFetch('/products?limit=1000'),
      fetch('/api/settings/public').then(r => (r.ok ? r.json() : null)).catch(() => null),
    ])
      .then(async ([productsRes, publicSettings]) => {
        const data = (await productsRes.json()) as { items?: ProductOption[]; error?: string };
        if (!productsRes.ok) throw new Error(getResponseError(data, 'Could not load products.'));
        if (active) {
          setProducts(Array.isArray(data.items) ? data.items : []);
          if (publicSettings) setStoreSettings(publicSettings as Partial<StoreSettingsData>);
        }
      })
      .catch(loadError => {
        if (active) setProductsError(loadError instanceof Error ? loadError.message : 'Could not load products.');
      })
      .finally(() => {
        if (active) setProductsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectableOptions: SelectableProductItem[] = products.flatMap(product => {
    if (product.variants && product.variants.length > 0) {
      return product.variants.map(variant => {
        const vSku = variant.sku || variant.label || product.sku;
        return {
          key: makeItemKey(product._id, vSku),
          productId: product._id,
          variantSku: vSku,
          label: `${product.name} (${variant.label || vSku})`,
          sku: vSku,
          sellingPrice: Number(variant.sellingPrice ?? variant.price ?? product.sellingPrice),
          stock: Number(variant.stock ?? 0),
        };
      });
    }
    return [
      {
        key: makeItemKey(product._id),
        productId: product._id,
        label: product.name,
        sku: product.sku,
        sellingPrice: product.sellingPrice,
        stock: product.stock,
      },
    ];
  });

  const originalItemQuantities = order.items
    .map(item => `${makeItemKey(getOrderProductId(item), item.variantSku)}:${item.qty}`)
    .sort();
  const editedItemQuantities = items.map(item => `${item.key}:${item.qty}`).sort();
  const itemListChanged = JSON.stringify(originalItemQuantities) !== JSON.stringify(editedItemQuantities);
  const subtotal = itemListChanged ? items.reduce((sum, item) => sum + item.price * item.qty, 0) : Number(order.subtotal);
  const shipping = itemListChanged
    ? computeShippingPreview(subtotal, storeSettings, order.deliveryLocation)
    : Number(order.shippingCharge);
  const discount = itemListChanged ? Math.min(Number(order.discount) || 0, subtotal + shipping) : Number(order.discount);
  const estimatedTotal = itemListChanged ? Math.round((subtotal + shipping - discount) * 100) / 100 : Number(order.total);
  const paymentLocksTotal =
    order.paymentStatus === 'paid' || (order.paymentMethod === 'razorpay' && Boolean(order.razorpayOrderId));
  const totalWouldChange = Math.round(estimatedTotal * 100) !== Math.round(Number(order.total) * 100);
  const itemsLocked = !['pending', 'received', 'confirmed', 'accepted', 'processing'].includes(order.status);
  const addressLocked = ['assigned_delivery', 'shipped', 'out_for_delivery', 'delivered', 'completed'].includes(order.status);

  function addProduct() {
    const selectedOpt = selectableOptions.find(opt => opt.key === optionToAdd);
    if (!selectedOpt) return;
    const historicalItem = order.items.find(
      item => makeItemKey(getOrderProductId(item), item.variantSku) === selectedOpt.key,
    );
    setItems(current => {
      const existing = current.find(item => item.key === selectedOpt.key);
      if (existing) {
        return current.map(item => (item.key === selectedOpt.key ? { ...item, qty: item.qty + 1 } : item));
      }
      return [
        ...current,
        {
          key: selectedOpt.key,
          productId: selectedOpt.productId,
          variantSku: selectedOpt.variantSku,
          qty: 1,
          name: historicalItem?.name || selectedOpt.label,
          sku: historicalItem?.sku || selectedOpt.sku,
          price: historicalItem?.price ?? selectedOpt.sellingPrice,
        },
      ];
    });
    setOptionToAdd('');
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await apiFetch(`/orders/${order._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: items.map(item => ({
            productId: item.productId,
            ...(item.variantSku ? { variantSku: item.variantSku } : {}),
            qty: item.qty,
          })),
          address,
          notes,
        }),
      });
      const data = (await response.json()) as OrderRecord & { error?: string };
      if (!response.ok) throw new Error(getResponseError(data, 'Could not save order changes.'));
      onSaved(data);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save order changes.');
    } finally {
      setBusy(false);
    }
  }

  const inputClass =
    'w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100';

  return (
    <form onSubmit={save} className="space-y-5">
      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-gray-800">Order items</h3>
          <span className="text-xs text-gray-500">
            {items.length} line{items.length === 1 ? '' : 's'}
          </span>
        </div>
        {itemsLocked && (
          <p className="mb-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
            Items are locked after packing begins. Delivery details and notes can still be edited.
          </p>
        )}
        <div className="space-y-3">
          {items.map((item, index) => (
            <div key={`${item.key}-${index}`} className="grid grid-cols-1 gap-2 rounded-xl bg-gray-50 p-3 sm:grid-cols-[minmax(0,1fr)_90px_auto] sm:items-center">
              <select
                aria-label={`Product for item ${index + 1}`}
                value={item.key}
                disabled={itemsLocked || productsLoading || Boolean(productsError)}
                onChange={event => {
                  const opt = selectableOptions.find(candidate => candidate.key === event.target.value);
                  if (!opt) return;
                  if (items.some((candidate, candidateIndex) => candidateIndex !== index && candidate.key === opt.key)) {
                    setError('This product option can only appear once. Change its quantity instead.');
                    return;
                  }
                  const historicalItem = order.items.find(
                    candidate => makeItemKey(getOrderProductId(candidate), candidate.variantSku) === opt.key,
                  );
                  setError('');
                  setItems(current =>
                    current.map((candidate, candidateIndex) =>
                      candidateIndex === index
                        ? {
                            ...candidate,
                            key: opt.key,
                            productId: opt.productId,
                            variantSku: opt.variantSku,
                            name: historicalItem?.name || opt.label,
                            sku: historicalItem?.sku || opt.sku,
                            price: historicalItem?.price ?? opt.sellingPrice,
                          }
                        : candidate,
                    ),
                  );
                }}
                className={inputClass}
              >
                {!selectableOptions.some(opt => opt.key === item.key) && (
                  <option value={item.key}>{item.name} (current item)</option>
                )}
                {selectableOptions.map(opt => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label} · ₹{opt.sellingPrice} · stock {opt.stock}
                  </option>
                ))}
              </select>
              <input
                aria-label={`Quantity for ${item.name}`}
                type="number"
                min="1"
                max="999"
                value={item.qty}
                disabled={itemsLocked}
                onChange={event => {
                  const qty = Math.max(1, Math.min(999, Number(event.target.value) || 1));
                  setItems(current =>
                    current.map((candidate, candidateIndex) => (candidateIndex === index ? { ...candidate, qty } : candidate)),
                  );
                }}
                className={inputClass}
              />
              <button
                type="button"
                disabled={itemsLocked || items.length === 1}
                onClick={() => setItems(current => current.filter((_, candidateIndex) => candidateIndex !== index))}
                className="rounded-lg px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Remove
              </button>
              <p className="text-xs text-gray-500 sm:col-span-3">
                {item.sku} · ₹{item.price} each
              </p>
            </div>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <select
            aria-label="Add product"
            value={optionToAdd}
            disabled={itemsLocked || productsLoading || Boolean(productsError)}
            onChange={event => setOptionToAdd(event.target.value)}
            className={`${inputClass} flex-1`}
          >
            <option value="">Add a product...</option>
            {selectableOptions.map(opt => (
              <option key={opt.key} value={opt.key}>
                {opt.label} · ₹{opt.sellingPrice} · stock {opt.stock}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={addProduct}
            disabled={itemsLocked || !optionToAdd || productsLoading || Boolean(productsError)}
            className="rounded-lg bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-700 disabled:opacity-40"
          >
            Add
          </button>
        </div>
        {productsLoading && <p className="mt-2 text-xs text-gray-500">Loading available products...</p>}
        {productsError && <p role="alert" className="mt-2 text-xs text-red-600">{productsError}</p>}
      </section>

      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <h3 className="mb-3 text-sm font-bold text-gray-800">Delivery details</h3>
        {addressLocked && (
          <p className="mb-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
            The delivery address is locked after the order is assigned for delivery.
          </p>
        )}
        <fieldset disabled={addressLocked} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <input required aria-label="Recipient name" placeholder="Recipient name" value={address.name} onChange={event => setAddress({ ...address, name: event.target.value })} className={inputClass} />
          <input required aria-label="Phone number" placeholder="Phone number" value={address.phone} onChange={event => setAddress({ ...address, phone: event.target.value })} className={inputClass} />
          <input required aria-label="Address line 1" placeholder="Address line 1" value={address.line1} onChange={event => setAddress({ ...address, line1: event.target.value })} className={`${inputClass} sm:col-span-2`} />
          <input aria-label="Address line 2" placeholder="Address line 2" value={address.line2} onChange={event => setAddress({ ...address, line2: event.target.value })} className={`${inputClass} sm:col-span-2`} />
          <input required aria-label="City" placeholder="City" value={address.city} onChange={event => setAddress({ ...address, city: event.target.value })} className={inputClass} />
          <input required aria-label="State" placeholder="State" value={address.state} onChange={event => setAddress({ ...address, state: event.target.value })} className={inputClass} />
          <input required aria-label="PIN code" placeholder="PIN code" value={address.pincode} onChange={event => setAddress({ ...address, pincode: event.target.value })} className={inputClass} />
          <input required aria-label="Country" placeholder="Country" value={address.country} onChange={event => setAddress({ ...address, country: event.target.value })} className={inputClass} />
        </fieldset>
        <label className="mt-3 block text-sm font-semibold text-gray-700">
          Order notes
          <textarea maxLength={500} value={notes} onChange={event => setNotes(event.target.value)} className={`${inputClass} mt-1 min-h-20 resize-y`} />
        </label>
      </section>

      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <h3 className="text-sm font-bold text-gray-800">Total preview</h3>
        <dl className="mt-2 space-y-1 text-sm">
          <div className="flex justify-between"><dt>Subtotal</dt><dd>₹{subtotal.toFixed(2)}</dd></div>
          <div className="flex justify-between"><dt>Shipping</dt><dd>₹{shipping.toFixed(2)}</dd></div>
          <div className="flex justify-between"><dt>{order.couponCode && itemListChanged ? 'Current discount estimate' : 'Existing discount'}</dt><dd>-₹{discount.toFixed(2)}</dd></div>
          <div className="flex justify-between border-t border-gray-100 pt-2 font-bold">
            <dt>Total</dt>
            <dd>{order.couponCode && itemListChanged ? 'Recalculated on save' : `₹${estimatedTotal.toFixed(2)}`}</dd>
          </div>
        </dl>
        {order.couponCode && (
          <p className="mt-2 text-xs text-gray-500">Coupon {order.couponCode} is recalculated from its current terms when item changes are saved.</p>
        )}
        {paymentLocksTotal && (
          <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-800">
            Payment is already paid or checkout has started. You can edit details, but the total must remain ₹{Number(order.total).toFixed(2)}. Cash collection, additional charges, and refunds must be handled separately.
          </p>
        )}
      </section>

      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="flex justify-end gap-2 pb-2">
        <button type="button" onClick={onCancel} className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50">Cancel</button>
        <button type="submit" disabled={busy || (paymentLocksTotal && totalWouldChange && !order.couponCode)} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50">
          {busy ? 'Saving...' : 'Save order'}
        </button>
      </div>
    </form>
  );
}

function OrdersContent() {
  const searchParams = useSearchParams();
  const currentStatus = searchParams.get('status') || '';

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [pagination, setPagination] = useState<{ status: string; page: number }>({ status: currentStatus, page: 1 });
  const page = pagination.status === currentStatus ? pagination.page : 1;
  const [searchQ, setSearchQ] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selected, setSelected] = useState<OrderRecord | null>(null);
  const [newStatus, setNewStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [recheckingPayment, setRecheckingPayment] = useState(false);
  const [etaModal, setEtaModal] = useState(false);
  const [etaMinutes, setEtaMinutes] = useState('30');
  const [rejectModal, setRejectModal] = useState(false);
  const [rejectRemark, setRejectRemark] = useState('');
  const [slideOverTab, setSlideOverTab] = useState<'summary' | 'kot' | 'edit'>('summary');
  const detailRequestRef = useRef(0);
  const listAbortRef = useRef<AbortController | null>(null);

  const setPage = (updater: number | ((p: number) => number)) => {
    setPagination(prev => {
      const basePage = prev.status === currentStatus ? prev.page : 1;
      const next = typeof updater === 'function' ? updater(basePage) : updater;
      return { status: currentStatus, page: Math.max(1, next) };
    });
  };

  const load = useCallback(
    async (isPolling = false) => {
      if (listAbortRef.current) listAbortRef.current.abort();
      const controller = new AbortController();
      listAbortRef.current = controller;
      if (!isPolling) setLoading(true);

      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (currentStatus) params.set('status', currentStatus);
      if (searchQ.trim()) params.set('q', searchQ.trim());
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', toDate);

      try {
        const res = await apiFetch(`/orders?${params}`, { signal: controller.signal });
        if (res.ok) {
          const data = (await res.json()) as { items?: OrderRecord[]; total?: number };
          setOrders(Array.isArray(data.items) ? data.items : []);
          setTotal(typeof data.total === 'number' ? data.total : 0);
        }
      } catch (e: unknown) {
        if (e instanceof Error && e.name === 'AbortError') return;
        console.error(e);
      } finally {
        if (!isPolling && !controller.signal.aborted) setLoading(false);
      }
    },
    [currentStatus, fromDate, page, searchQ, toDate],
  );

  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => {
      window.clearTimeout(timer);
      listAbortRef.current?.abort();
    };
  }, [load]);

  async function openOrder(order: OrderRecord) {
    const requestId = ++detailRequestRef.current;
    setSelected(order);
    setNewStatus(order.status);
    setSlideOverTab('summary');
    setDetailLoading(true);
    setDetailError('');
    setActionError('');
    try {
      const response = await apiFetch(`/orders/${order._id}`);
      const data = (await response.json()) as OrderRecord & { error?: string };
      if (!response.ok) throw new Error(getResponseError(data, 'Could not load order details.'));
      if (requestId === detailRequestRef.current) {
        setSelected(data);
        setNewStatus(data.status);
      }
    } catch (error) {
      if (requestId === detailRequestRef.current) {
        setDetailError(error instanceof Error ? error.message : 'Could not load order details.');
      }
    } finally {
      if (requestId === detailRequestRef.current) setDetailLoading(false);
    }
  }

  function closeOrder() {
    detailRequestRef.current += 1;
    setSelected(null);
    setDetailLoading(false);
    setDetailError('');
    setActionError('');
  }

  useEffect(() => {
    const handleRefresh = () => void loadRef.current(true);
    window.addEventListener('admin:new_order', handleRefresh);
    window.addEventListener('admin:order_status_update', handleRefresh);
    const interval = setInterval(() => void loadRef.current(true), 30000);
    return () => {
      window.removeEventListener('admin:new_order', handleRefresh);
      window.removeEventListener('admin:order_status_update', handleRefresh);
      clearInterval(interval);
    };
  }, []);

  async function openInvoice(orderId: string) {
    const w = window.open('', '_blank');
    if (!w) {
      void showAlert('Please allow pop-ups in your browser to view invoices.', 'Popup blocked');
      return;
    }
    w.document.write('<p style="font-family:sans-serif;padding:24px;">Loading invoice...</p>');
    try {
      const res = await apiFetch(`/invoices/${orderId}`);
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        w.close();
        void showAlert(data.error || `Could not load invoice (HTTP ${res.status})`, 'Invoice error');
        return;
      }
      const html = await res.text();
      w.document.open();
      w.document.write(html);
      w.document.close();
    } catch {
      w.close();
      void showAlert('Failed to load invoice.', 'Invoice error');
    }
  }

  async function updateStatus(statusToSet = newStatus, note = '', eta?: string) {
    if (!selected || !statusToSet) return;
    if (statusToSet === 'out_for_delivery' && (!Number.isFinite(Number(eta)) || Number(eta) < 1 || Number(eta) > 300)) {
      setEtaModal(true);
      return;
    }
    setActionBusy(true);
    setActionError('');
    try {
      const body: { status: string; note: string; etaMinutes?: number } = { status: statusToSet, note };
      if (statusToSet === 'out_for_delivery' && eta) body.etaMinutes = Number(eta);
      const response = await apiFetch(`/orders/${selected._id}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await response.json()) as OrderRecord & { error?: string };
      if (!response.ok) throw new Error(getResponseError(data, 'Could not update order status.'));
      setSelected(current => (current?._id === data._id ? { ...current, ...data } : current));
      setNewStatus(data.status);
      void load(true);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not update order status.');
    } finally {
      setActionBusy(false);
    }
  }

  async function collectCash() {
    if (!selected) return;
    if (!(await showConfirm(`Confirm that ₹${Number(selected.total).toFixed(2)} cash was collected for order #${selected.orderNumber}?`, 'Confirm cash collection'))) return;
    setActionBusy(true);
    setActionError('');
    try {
      const response = await apiFetch(`/orders/${selected._id}/collect-cash`, { method: 'PUT' });
      const data = (await response.json()) as OrderRecord & { error?: string };
      if (!response.ok) throw new Error(getResponseError(data, 'Could not record cash collection.'));
      setSelected(current => (current?._id === data._id ? { ...current, ...data } : current));
      void load(true);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not record cash collection.');
    } finally {
      setActionBusy(false);
    }
  }

  async function recheckPayment() {
    if (!selected) return;
    setRecheckingPayment(true);
    setActionError('');
    try {
      const response = await apiFetch(`/orders/${selected._id}/recheck-payment`, { method: 'POST' });
      const data = (await response.json()) as OrderRecord & { error?: string };
      if (!response.ok) throw new Error(getResponseError(data, 'Could not recheck payment.'));
      setSelected(data);
      setNewStatus(data.status);
      void load(true);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not recheck payment.');
    } finally {
      setRecheckingPayment(false);
    }
  }

  async function handleExport() {
    setExporting(true);
    try {
      const allItems: OrderRecord[] = [];
      let currentPage = 1;
      let totalOrders = 0;
      do {
        const params = new URLSearchParams({ page: String(currentPage), limit: '200' });
        if (currentStatus) params.set('status', currentStatus);
        if (searchQ.trim()) params.set('q', searchQ.trim());
        if (fromDate) params.set('from', fromDate);
        if (toDate) params.set('to', toDate);
        const res = await apiFetch(`/orders?${params}`);
        if (!res.ok) throw new Error('Failed to export orders');
        const data = (await res.json()) as { items?: OrderRecord[]; total?: number };
        const pageItems = Array.isArray(data.items) ? data.items : [];
        allItems.push(...pageItems);
        totalOrders = typeof data.total === 'number' ? data.total : allItems.length;
        if (pageItems.length === 0) break;
        currentPage += 1;
      } while (allItems.length < totalOrders);

      exportToCSV(`orders_export_${currentStatus || 'all'}`, allItems);
    } catch {
      void showAlert('Failed to export orders', 'Export failed');
    } finally {
      setExporting(false);
    }
  }

  const activeLabel = currentStatus ? currentStatus.replace(/_/g, ' ') : 'All Orders';

  return (
    <div className="relative h-full flex flex-col">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-4 gap-4 shrink-0">
        <div className="flex items-center gap-3">
          <Link href="/dashboard" className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50" aria-label="Back to dashboard">
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" /></svg>
            <span className="hidden sm:inline">Back</span>
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-gray-800 capitalize">{activeLabel}</h1>
            <p className="text-sm text-gray-500 mt-1">Manage and track your {activeLabel.toLowerCase()}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleExport()}
          disabled={exporting}
          className="bg-white border border-gray-200 text-gray-700 px-4 py-2 rounded-xl text-sm font-bold hover:bg-gray-50 flex items-center gap-2 shadow-sm transition-all self-start sm:self-auto disabled:opacity-50"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
          {exporting ? 'Exporting...' : 'Export CSV'}
        </button>
      </div>

      {/* Filters */}
      <div className="mb-4 flex flex-wrap items-center gap-3 shrink-0">
        <input
          type="search"
          value={searchQ}
          onChange={e => {
            setSearchQ(e.target.value);
            setPage(1);
          }}
          placeholder="Search order #, customer name, email, phone..."
          className="w-full sm:max-w-xs rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
        />
        <div className="flex items-center gap-2 text-xs text-gray-500">
          <label className="flex items-center gap-1.5">
            <span>From</span>
            <input
              type="date"
              value={fromDate}
              onChange={e => {
                setFromDate(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-gray-200 bg-white px-2.5 py-2 text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-indigo-300"
            />
          </label>
          <label className="flex items-center gap-1.5">
            <span>To</span>
            <input
              type="date"
              value={toDate}
              onChange={e => {
                setToDate(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-gray-200 bg-white px-2.5 py-2 text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-indigo-300"
            />
          </label>
          {(searchQ || fromDate || toDate) && (
            <button
              type="button"
              onClick={() => {
                setSearchQ('');
                setFromDate('');
                setToDate('');
                setPage(1);
              }}
              className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden flex flex-col">
        <div className="overflow-x-auto flex-1">
          <table className="w-full text-sm">
            <thead className="bg-gray-50/80 text-gray-600 border-b border-gray-100 sticky top-0 z-10">
              <tr>
                <th className="px-5 py-4 text-left font-semibold">Order #</th>
                <th className="px-5 py-4 text-left font-semibold">Customer</th>
                <th className="px-5 py-4 text-left font-semibold">Items</th>
                <th className="px-5 py-4 text-left font-semibold">Total</th>
                <th className="px-5 py-4 text-left font-semibold">Payment</th>
                <th className="px-5 py-4 text-left font-semibold">Status</th>
                <th className="px-5 py-4 text-left font-semibold">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-400">Loading orders...</td></tr>
              ) : (
                orders.map(o => (
                  <tr key={o._id} onClick={() => void openOrder(o)} className="hover:bg-indigo-50/40 cursor-pointer transition-colors group">
                    <td className="px-4 py-3 font-mono text-xs font-bold text-indigo-600 group-hover:text-indigo-800">{o.orderNumber}</td>
                    <td className="px-4 py-3 text-gray-700 font-medium">{o.customer?.name || o.customer?.email || o.address?.name || '—'}</td>
                    <td className="px-4 py-3 text-gray-500">{o.items?.length} items</td>
                    <td className="px-4 py-3 font-bold text-gray-800">₹{o.total}</td>
                    <td className="px-4 py-3">
                      <span className="block text-xs font-semibold text-gray-700">
                        {PAYMENT_METHOD_LABEL[o.paymentMethod] || o.paymentMethod}
                      </span>
                      <span className={`mt-1 inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${o.paymentStatus === 'paid' ? 'bg-emerald-100 text-emerald-700' : o.paymentStatus === 'failed' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'}`}>
                        {o.paymentStatus === 'pending' && o.paymentMethod === 'cod' ? 'Collect cash' : o.paymentStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide whitespace-nowrap ${STATUS_COLOR[o.status] || 'bg-gray-100 text-gray-600'}`}>
                        {o.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-500 text-xs font-medium">
                      {new Date(o.createdAt).toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </td>
                  </tr>
                ))
              )}
              {!loading && orders.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-400 font-medium">No orders found</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {total > 20 && (
          <div className="flex justify-between items-center px-6 py-4 border-t border-gray-100 bg-gray-50/50 shrink-0">
            <span className="text-sm font-medium text-gray-500">{total} total orders</span>
            <div className="flex gap-2">
              <button disabled={page === 1} onClick={() => setPage(p => p - 1)} className="px-4 py-2 border border-gray-200 bg-white rounded-lg text-sm font-bold disabled:opacity-40 hover:bg-gray-50 transition-colors">
                Previous
              </button>
              <button disabled={page * 20 >= total} onClick={() => setPage(p => p + 1)} className="px-4 py-2 border border-gray-200 bg-white rounded-lg text-sm font-bold disabled:opacity-40 hover:bg-gray-50 transition-colors">
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Slide-over Order Details */}
      {selected && (
        <>
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-40 transition-opacity" onClick={closeOrder} />
          <div className="fixed inset-y-0 right-0 z-50 w-full max-w-2xl bg-white shadow-2xl flex flex-col transform transition-transform animate-slide-in">
            <div className="px-3 py-3 sm:px-6 sm:py-5 border-b border-gray-100 bg-gray-50/50 flex items-center justify-between gap-2 shrink-0">
              <div className="flex min-w-0 items-center gap-3">
                <button type="button" onClick={closeOrder} aria-label="Back to orders" className="shrink-0 rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-800">
                  <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" /></svg>
                </button>
                <div className="min-w-0">
                  <div className="flex items-center gap-3">
                    <h2 className="text-base sm:text-xl font-extrabold text-gray-900 truncate">Order #{selected.orderNumber}</h2>
                    <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wide whitespace-nowrap ${STATUS_COLOR[selected.status] || 'bg-gray-100 text-gray-600'}`}>
                      {selected.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="text-sm text-gray-500 mt-1 font-medium">{new Date(selected.createdAt).toLocaleString('en-IN')}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void openInvoice(selected._id)}
                  className="bg-white border border-gray-200 text-gray-700 px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-gray-50 transition-colors shadow-sm flex items-center gap-1.5"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
                  Invoice
                </button>
                <button type="button" onClick={closeOrder} aria-label="Close order details" className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>
            </div>

            <div className="flex overflow-x-auto border-b border-gray-100 px-2 sm:px-6 shrink-0">
              {[
                { id: 'summary', label: 'Order Summary' },
                { id: 'kot', label: 'KOT (Kitchen)' },
                { id: 'edit', label: 'Edit Order' },
              ].map(t => (
                <button
                  key={t.id}
                  type="button"
                  disabled={detailLoading || Boolean(detailError)}
                  onClick={() => setSlideOverTab(t.id as 'summary' | 'kot' | 'edit')}
                  className={`shrink-0 px-3 py-3 sm:px-4 text-xs sm:text-sm font-bold tracking-wide uppercase transition-colors border-b-2 disabled:cursor-not-allowed disabled:opacity-50 ${slideOverTab === t.id ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-3 sm:p-6 bg-gray-50/30">
              {detailError && <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{detailError}</p>}
              {detailLoading && <p className="mb-4 text-sm text-gray-500">Loading order details...</p>}

              {slideOverTab === 'summary' && !detailLoading && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-6">
                    <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
                      <h3 className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-2">Customer Details</h3>
                      <p className="font-bold text-gray-800">{selected.customer?.name || 'Guest User'}</p>
                      <p className="text-sm text-gray-600 mt-1">{selected.customer?.email || '—'}</p>
                      <p className="text-sm text-gray-600">{selected.customer?.mobile || selected.address?.phone || '—'}</p>
                    </div>
                    <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
                      <h3 className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-2">Delivery Address</h3>
                      <p className="font-semibold text-gray-800">{selected.address?.name || '—'}</p>
                      <p className="text-sm text-gray-600 mt-1">{selected.address?.line1} {selected.address?.line2}</p>
                      <p className="text-sm text-gray-600">{selected.address?.city}, {selected.address?.state} {selected.address?.pincode}</p>
                    </div>
                  </div>

                  <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Payment</h3>
                        <p className="mt-1 font-semibold text-gray-900">{PAYMENT_METHOD_LABEL[selected.paymentMethod] || selected.paymentMethod}</p>
                        <p className="mt-0.5 text-xs text-gray-500">
                          {selected.paymentMethod === 'cod' && selected.paymentStatus === 'pending'
                            ? `₹${Number(selected.total).toLocaleString('en-IN')} due on delivery`
                            : `₹${Number(selected.total).toLocaleString('en-IN')} · ${selected.paymentStatus}`}
                        </p>
                      </div>
                      <span className={`rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide ${selected.paymentStatus === 'paid' ? 'bg-emerald-100 text-emerald-700' : selected.paymentStatus === 'failed' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`}>
                        {selected.paymentStatus === 'pending' && selected.paymentMethod === 'cod' ? 'Cash to collect' : selected.paymentStatus}
                      </span>
                      {selected.paymentMethod === 'razorpay' && selected.razorpayOrderId && (
                        <button
                          type="button"
                          onClick={() => void recheckPayment()}
                          disabled={recheckingPayment || actionBusy}
                          title="Recheck Razorpay payment status"
                          aria-label="Recheck Razorpay payment status"
                          className="ml-auto inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-indigo-200 bg-white text-indigo-600 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <svg className={`h-4 w-4 ${recheckingPayment ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 11a8.1 8.1 0 10-2.3 5.7M20 4v7h-7" />
                          </svg>
                        </button>
                      )}
                    </div>
                  </section>

                  <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                    <div className="px-4 py-3 bg-gray-50/50 border-b border-gray-100">
                      <h3 className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Order Items</h3>
                    </div>
                    <ul className="divide-y divide-gray-50">
                      {selected.items?.map((item, idx) => (
                        <li key={idx} className="flex items-center gap-4 p-4">
                          <div className="w-12 h-12 rounded-xl bg-gray-100 shrink-0 border border-gray-200 overflow-hidden">
                            {item.image ? (
                              <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-gray-400">?</div>
                            )}
                          </div>
                          <div className="flex-1">
                            <p className="font-bold text-gray-800 text-sm">{item.name}</p>
                            <p className="text-xs text-gray-500">SKU: {item.sku}</p>
                          </div>
                          <div className="text-right">
                            <p className="font-bold text-gray-800">₹{item.price}</p>
                            <p className="text-xs font-semibold text-gray-500">Qty: {item.qty}</p>
                          </div>
                        </li>
                      ))}
                    </ul>
                    <div className="bg-gray-50/50 p-4 border-t border-gray-100 space-y-2">
                      <div className="flex justify-between text-sm"><span className="text-gray-500 font-medium">Subtotal</span><span className="font-bold text-gray-700">₹{selected.subtotal}</span></div>
                      <div className="flex justify-between text-sm"><span className="text-gray-500 font-medium">Shipping</span><span className="font-bold text-gray-700">₹{selected.shippingCharge}</span></div>
                      {selected.discount > 0 && <div className="flex justify-between text-sm"><span className="text-emerald-600 font-medium">Discount</span><span className="font-bold text-emerald-600">-₹{selected.discount}</span></div>}
                      <div className="pt-2 border-t border-gray-200 flex justify-between"><span className="font-extrabold text-gray-900">Total</span><span className="font-extrabold text-indigo-600 text-lg">₹{selected.total}</span></div>
                    </div>
                  </div>

                  <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Edit history</h3>
                    {selected.editHistory?.length ? (
                      <ol className="mt-3 space-y-4">
                        {[...selected.editHistory].reverse().map((entry, index) => {
                          const editor = typeof entry.editedBy === 'object' ? entry.editedBy : null;
                          return (
                            <li key={`${entry._id || index}`} className="border-l-2 border-indigo-100 pl-3">
                              <p className="text-sm font-semibold text-gray-800">{editor?.name || editor?.email || 'Staff member'}</p>
                              <p className="text-xs text-gray-500">{new Date(entry.editedAt).toLocaleString('en-IN')}{entry.note ? ` · ${entry.note}` : ''}</p>
                              <ul className="mt-2 space-y-2">
                                {entry.changes?.map((change, changeIndex) => (
                                  <li key={`${change.field}-${changeIndex}`} className="text-xs leading-5 text-gray-600">
                                    <span className="font-semibold capitalize">{change.field.replace(/([A-Z])/g, ' $1')}</span>
                                    <span className="block break-words text-gray-500">
                                      {summarizeEditValue(change.field, change.oldValue)} → {summarizeEditValue(change.field, change.newValue)}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            </li>
                          );
                        })}
                      </ol>
                    ) : (
                      <p className="mt-2 text-sm text-gray-400">No edits have been recorded.</p>
                    )}
                  </section>

                  <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Status history</h3>
                    {selected.statusHistory?.length ? (
                      <ol className="mt-3 space-y-3">
                        {[...selected.statusHistory].reverse().map((entry, index) => {
                          const editor = typeof entry.changedBy === 'object' ? entry.changedBy : null;
                          return (
                            <li key={`${entry._id || index}`} className="flex items-start justify-between gap-3 text-sm">
                              <div>
                                <p className="font-semibold capitalize text-gray-800">{String(entry.status).replace(/_/g, ' ')}</p>
                                {entry.note && <p className="mt-0.5 text-xs text-gray-500">{entry.note}</p>}
                                <p className="mt-0.5 text-xs text-gray-500">{editor?.name || editor?.email || 'System'}</p>
                              </div>
                              <time className="shrink-0 text-right text-xs text-gray-400">{new Date(entry.at).toLocaleString('en-IN')}</time>
                            </li>
                          );
                        })}
                      </ol>
                    ) : (
                      <p className="mt-2 text-sm text-gray-400">No status changes recorded.</p>
                    )}
                  </section>
                </div>
              )}

              {slideOverTab === 'kot' && (
                <div className="bg-yellow-50 p-6 rounded-2xl border border-yellow-200 shadow-sm max-w-sm mx-auto font-mono text-sm relative">
                  <div className="absolute top-4 right-4 flex gap-2">
                    <button
                      type="button"
                      onClick={() => printKotTicket(selected)}
                      className="p-2 bg-white rounded-lg shadow-sm text-gray-600 hover:text-indigo-600 border border-yellow-200 transition-colors"
                      title="Print KOT"
                      aria-label="Print KOT"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
                    </button>
                  </div>
                  <h3 className="text-center font-bold text-lg mb-1 border-b border-yellow-300 pb-2">KOT TICKET</h3>
                  <p className="mt-3"><strong>Order:</strong> #{selected.orderNumber}</p>
                  <p><strong>Date:</strong> {new Date(selected.createdAt).toLocaleString('en-IN')}</p>
                  <div className="my-4 border-t border-dashed border-yellow-400" />
                  <table className="w-full text-left">
                    <thead><tr><th className="pb-2">Item</th><th className="pb-2 text-right">Qty</th></tr></thead>
                    <tbody>
                      {selected.items?.map((item, idx) => (
                        <tr key={idx}><td className="py-1 pr-4">{item.name}</td><td className="py-1 text-right font-bold text-lg">x{item.qty}</td></tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="my-4 border-t border-dashed border-yellow-400" />
                  <p><strong>Notes:</strong> {selected.notes || 'None'}</p>
                </div>
              )}

              {slideOverTab === 'edit' && !detailLoading && (
                <OrderEditForm
                  key={selected._id}
                  order={selected}
                  onCancel={() => setSlideOverTab('summary')}
                  onSaved={updatedOrder => {
                    setSelected(updatedOrder);
                    setNewStatus(updatedOrder.status);
                    setActionError('');
                    setSlideOverTab('summary');
                    void load(true);
                  }}
                />
              )}
            </div>

            {slideOverTab !== 'edit' && !detailLoading && !detailError && (
              <div className="p-4 border-t border-gray-100 bg-white shrink-0 shadow-[0_-4px_20px_rgba(0,0,0,0.03)] flex flex-col gap-3">
                {actionError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{actionError}</p>}
                {selected.paymentMethod === 'cod' && selected.paymentStatus === 'pending' && !['cancelled', 'returned', 'refunded', 'abandoned'].includes(selected.status) && (
                  <button type="button" onClick={() => void collectCash()} disabled={actionBusy} className="min-h-11 w-full rounded-xl border border-emerald-200 bg-emerald-50 py-3 text-sm font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50">
                    {actionBusy ? 'Updating payment...' : `Collect ₹${Number(selected.total).toLocaleString('en-IN')} cash`}
                  </button>
                )}
                {['pending', 'received', 'confirmed'].includes(selected.status) ? (
                  <div className="flex gap-3">
                    <button type="button" onClick={() => void updateStatus('accepted')} disabled={actionBusy} className="flex-1 bg-emerald-500 hover:bg-emerald-600 text-white py-3 rounded-xl text-sm font-extrabold uppercase tracking-widest transition-all shadow-sm disabled:opacity-50">
                      Accept Order
                    </button>
                    <button type="button" onClick={() => setRejectModal(true)} disabled={actionBusy} className="flex-1 bg-red-500 hover:bg-red-600 text-white py-3 rounded-xl text-sm font-extrabold uppercase tracking-widest transition-all shadow-sm disabled:opacity-50">
                      Reject Order
                    </button>
                  </div>
                ) : NEXT_STEP[selected.status] && (
                  <button
                    type="button"
                    onClick={() => void updateStatus(NEXT_STEP[selected.status])}
                    disabled={actionBusy}
                    className="w-full bg-emerald-500 hover:bg-emerald-600 text-white py-3 rounded-xl text-sm font-extrabold uppercase tracking-widest transition-all shadow-sm flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <span>Mark as {NEXT_STEP[selected.status].replace(/_/g, ' ')}</span>
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M14 5l7 7m0 0l-7 7m7-7H3" /></svg>
                  </button>
                )}
                <div className="flex gap-3 items-end">
                  <div className="flex-1">
                    <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Manual Update</label>
                    <select
                      value={newStatus}
                      onChange={e => setNewStatus(e.target.value)}
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm font-medium text-gray-700 focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 outline-none capitalize"
                    >
                      {STATUSES.map(s => (
                        <option key={s} value={s}>
                          {s.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => void updateStatus(newStatus)}
                    disabled={actionBusy || newStatus === selected.status}
                    className="bg-indigo-600 text-white px-5 py-2 rounded-lg text-sm font-semibold hover:bg-indigo-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {actionBusy ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      <style jsx>{`
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
        @keyframes slideIn {
          from { transform: translateX(100%); }
          to { transform: translateX(0); }
        }
        .animate-slide-in {
          animation: slideIn 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
      `}</style>

      {rejectModal && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-3 backdrop-blur-sm sm:items-center sm:p-4" onClick={() => setRejectModal(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby="reject-order-title" className="w-full max-w-sm rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:p-6" onClick={e => e.stopPropagation()}>
            <h3 id="reject-order-title" className="text-lg font-extrabold text-gray-900 mb-1">Reject Order</h3>
            <p className="text-sm text-gray-500 mb-4">Provide a reason for the customer (optional).</p>
            <textarea
              autoFocus
              rows={3}
              maxLength={300}
              value={rejectRemark}
              onChange={e => setRejectRemark(e.target.value)}
              placeholder='e.g. "This item is currently out of stock."'
              className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm text-gray-800 outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100 resize-none mb-4"
            />
            <div className="flex gap-3">
              <button type="button" onClick={() => { setRejectModal(false); setRejectRemark(''); }} className="min-h-11 flex-1 border border-gray-200 rounded-xl py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-50">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  setRejectModal(false);
                  void updateStatus('cancelled', rejectRemark);
                  setRejectRemark('');
                }}
                className="min-h-11 flex-1 bg-red-500 hover:bg-red-600 text-white rounded-xl py-2.5 text-sm font-extrabold transition-all"
              >
                Confirm Reject
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {etaModal && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-3 backdrop-blur-sm sm:items-center sm:p-4" onClick={() => setEtaModal(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby="delivery-eta-title" className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:p-6" onClick={event => event.stopPropagation()}>
            <div className="flex items-start justify-between mb-1">
              <h3 id="delivery-eta-title" className="text-lg font-extrabold text-gray-900">Set Delivery ETA</h3>
              <button type="button" onClick={() => setEtaModal(false)} className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors" aria-label="Close">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <p className="text-sm text-gray-500 mb-5">How many minutes until delivery? This will be sent to the customer.</p>
            <div className="grid grid-cols-3 gap-2 mb-4">
              {['15', '30', '45', '60', '90', '120'].map(m => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setEtaMinutes(m)}
                  className={`py-2.5 rounded-xl text-sm font-bold border transition-all ${
                    etaMinutes === m ? 'bg-emerald-500 text-white border-emerald-500' : 'bg-gray-50 text-gray-700 border-gray-200 hover:border-emerald-300'
                  }`}
                >
                  {Number(m) >= 60 ? `${Number(m) / 60} hr` : `${m} min`}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 mb-2">
              <input
                type="number"
                min="1"
                max="300"
                value={etaMinutes}
                onChange={e => setEtaMinutes(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-semibold text-gray-800 focus:outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
                placeholder="Custom minutes"
              />
              <span className="text-sm text-gray-500 shrink-0">min</span>
            </div>
            {etaMinutes && Number.isFinite(Number(etaMinutes)) && Number(etaMinutes) >= 1 && (
              <p className="text-xs text-emerald-700 font-semibold bg-emerald-50 px-3 py-2 rounded-lg mb-4">
                Customer will see:{' '}
                <span className="font-extrabold">
                  {Number(etaMinutes) >= 60
                    ? `${Math.floor(Number(etaMinutes) / 60)} hr${Number(etaMinutes) % 60 > 0 ? ` ${Number(etaMinutes) % 60} min` : ''}`
                    : `${etaMinutes} min`}
                </span>
              </p>
            )}
            <div className="flex gap-3">
              <button type="button" onClick={() => setEtaModal(false)} className="min-h-11 flex-1 border border-gray-200 rounded-xl py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-50">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  setEtaModal(false);
                  void updateStatus('out_for_delivery', '', etaMinutes);
                }}
                disabled={!etaMinutes || !Number.isFinite(Number(etaMinutes)) || Number(etaMinutes) < 1 || Number(etaMinutes) > 300}
                className="min-h-11 flex-1 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl py-2.5 text-sm font-extrabold disabled:opacity-50 transition-all"
              >
                Confirm &amp; Notify
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

export default function AdminOrdersPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-500 font-bold">Loading orders...</div>}>
      <OrdersContent />
    </Suspense>
  );
}

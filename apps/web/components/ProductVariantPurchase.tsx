'use client';

import { useState } from 'react';
import AddToCartButton from './AddToCartButton';
import WishlistButton from './WishlistButton';

interface ProductVariant {
  sku: string;
  label: string;
  mrp: number;
  price?: number;
  sellingPrice?: number;
  stock: number;
  gst?: number;
  image?: string;
}

interface Product {
  _id: string;
  name: string;
  mrp: number;
  sellingPrice: number;
  stock: number;
  gst?: number;
  images?: { url: string }[];
  variants?: ProductVariant[];
}

const fmt = (n: number) => n.toLocaleString('en-IN');

export default function ProductVariantPurchase({ product }: { product: Product }) {
  const variants = product.variants || [];
  const [selectedIndex, setSelectedIndex] = useState(0);
  const selectedVariant = variants[selectedIndex];
  const sellingPrice = selectedVariant
    ? selectedVariant.sellingPrice || selectedVariant.price || 0
    : product.sellingPrice;
  const mrp = selectedVariant?.mrp || product.mrp;
  const stock = selectedVariant ? selectedVariant.stock : product.stock;
  const discount = mrp > sellingPrice
    ? Math.round(((mrp - sellingPrice) / mrp) * 100)
    : 0;
  const savings = mrp - sellingPrice;
  const cartProduct = {
    _id: product._id,
    name: selectedVariant ? `${product.name} (${selectedVariant.label})` : product.name,
    sellingPrice,
    image: selectedVariant?.image || product.images?.[0]?.url,
    stock,
    ...(selectedVariant ? { variantSku: selectedVariant.sku } : {}),
  };

  return (
    <>
      {variants.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-gray-600 mb-2">Choose an option</p>
          <div className="flex flex-wrap gap-2">
            {variants.map((variant, index) => (
              <button key={`${variant.sku}-${index}`} type="button"
                aria-pressed={selectedIndex === index}
                onClick={() => setSelectedIndex(index)}
                className={`rounded-full border px-3.5 py-2 text-sm font-medium transition-colors ${selectedIndex === index ? 'border-primary bg-primary-light text-primary' : 'border-gray-200 bg-white text-gray-600 hover:border-gray-400'}`}>
                {variant.label || variant.sku}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl p-3.5 sm:p-4 shadow-sm">
        <div className="flex flex-wrap items-baseline gap-2">
          <span className="text-2xl sm:text-3xl font-bold text-gray-900">₹{fmt(sellingPrice)}</span>
          {discount > 0 && (
            <>
              <span className="text-sm sm:text-base text-gray-400 line-through">₹{fmt(mrp)}</span>
              <span className="bg-rose-500 text-white text-xs font-bold px-2 py-0.5 rounded-full">{discount}% OFF</span>
            </>
          )}
        </div>
        {savings > 0 && <p className="text-xs text-emerald-600 font-semibold mt-1">🎉 You save ₹{fmt(savings)}</p>}
        {!!product.gst && <p className="text-[11px] text-gray-400 mt-0.5">Incl. {product.gst}% GST</p>}
      </div>

      <div className="flex items-center gap-2 px-1">
        {stock > 0 ? (
          <>
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
            <span className="text-sm font-medium text-emerald-700">
              {stock <= 5 ? `⚡ Only ${stock} left!` : stock <= 10 ? `Only ${stock} left` : 'In Stock'}
            </span>
          </>
        ) : (
          <>
            <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" />
            <span className="text-sm font-medium text-red-600">Out of Stock</span>
          </>
        )}
      </div>

      <div className="hidden md:flex gap-3">
        <div className="flex-1">
          <AddToCartButton product={cartProduct} />
        </div>
        <WishlistButton productId={product._id} />
      </div>

      <div className="fixed bottom-[calc(58px+env(safe-area-inset-bottom))] left-0 right-0 z-40 md:hidden bg-white/95 backdrop-blur-sm border-t border-gray-100 px-3 py-2.5 flex items-center gap-2.5 shadow-[0_-2px_16px_rgba(0,0,0,0.08)]">
        <div className="shrink-0 min-w-0">
          <p className="text-sm font-bold text-gray-900 leading-none">₹{fmt(sellingPrice)}</p>
          {discount > 0 && <p className="text-[10px] text-gray-400 line-through mt-0.5">₹{fmt(mrp)}</p>}
        </div>
        <div className="flex-1 min-w-0">
          <AddToCartButton product={cartProduct} />
        </div>
        <WishlistButton productId={product._id} />
      </div>
    </>
  );
}

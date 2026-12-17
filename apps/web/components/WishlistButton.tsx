'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '../lib/apiFetch';

let cachedUserToken: string | null = null;
let cachedWishlistIds = new Set<string>();
let wishlistLoadPromise: Promise<Set<string>> | null = null;
let wishlistLoaded = false;

function loadWishlistIds(token: string): Promise<Set<string>> {
  if (cachedUserToken !== token) {
    cachedUserToken = token;
    cachedWishlistIds = new Set();
    wishlistLoadPromise = null;
    wishlistLoaded = false;
  }
  if (wishlistLoaded) return Promise.resolve(cachedWishlistIds);

  if (!wishlistLoadPromise) {
    wishlistLoadPromise = apiFetch('/wishlist/ids')
      .then(async response => {
        const ids = await response.json();
        if (!response.ok || !Array.isArray(ids)) {
          throw new Error('Unable to load your wishlist.');
        }
        const loadedIds = new Set<string>(ids.filter((id: unknown): id is string => typeof id === 'string'));
        if (cachedUserToken === token) {
          cachedWishlistIds = loadedIds;
          wishlistLoaded = true;
        }
        return loadedIds;
      })
      .finally(() => {
        if (cachedUserToken === token) wishlistLoadPromise = null;
      });
  }

  return wishlistLoadPromise;
}

export default function WishlistButton({ productId, compact = false }: { productId: string; compact?: boolean }) {
  const router = useRouter();
  const [inWishlist, setInWishlist] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const token = localStorage.getItem('token');
    if (!token) {
      setLoading(false);
      return () => { active = false; };
    }

    loadWishlistIds(token)
      .then(ids => {
        if (active) setInWishlist(ids.has(productId));
      })
      .catch(() => {
        if (active) setError('Unable to load your wishlist.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const updateFromCache = () => {
      if (cachedUserToken === token) setInWishlist(cachedWishlistIds.has(productId));
    };
    window.addEventListener('wishlist-updated', updateFromCache);
    return () => {
      active = false;
      window.removeEventListener('wishlist-updated', updateFromCache);
    };
  }, [productId]);

  async function toggle() {
    const token = localStorage.getItem('token');
    if (!token) {
      router.push('/login');
      return;
    }
    if (loading) return;

    setLoading(true);
    setError('');
    try {
      const response = await apiFetch(`/wishlist/${productId}`, {
        method: inWishlist ? 'DELETE' : 'POST',
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'Unable to update your wishlist.');
      }

      const nextIds = new Set(cachedWishlistIds);
      if (inWishlist) nextIds.delete(productId);
      else nextIds.add(productId);
      cachedUserToken = token;
      cachedWishlistIds = nextIds;
      wishlistLoaded = true;
      setInWishlist(!inWishlist);
      window.dispatchEvent(new Event('wishlist-updated'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update your wishlist.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <span className="relative inline-flex">
      <button
        type="button"
        onClick={toggle}
        disabled={loading}
        aria-label={inWishlist ? 'Remove from wishlist' : 'Add to wishlist'}
        aria-pressed={inWishlist}
        title={error || (inWishlist ? 'Remove from wishlist' : 'Add to wishlist')}
        className={`${compact ? 'h-10 w-10 rounded-full shadow-sm' : 'h-12 w-12 rounded-2xl md:h-11 md:w-11'} flex items-center justify-center border transition-all shrink-0 disabled:opacity-60 ${
          inWishlist
            ? 'border-rose-200 bg-rose-50 text-rose-500'
            : 'border-gray-200 bg-white text-gray-400 hover:border-rose-300 hover:text-rose-400'
        }`}
      >
        <svg className={compact ? 'h-4 w-4' : 'h-5 w-5'} fill={inWishlist ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
        </svg>
      </button>
      {error && <span role="alert" className="sr-only">{error}</span>}
    </span>
  );
}

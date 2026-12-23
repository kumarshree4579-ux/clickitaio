'use client';
import { useEffect, useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import API from '../lib/api';
import FadeImage from './FadeImage';

export default function HeroBanner() {
  const [banners, setBanners] = useState<any[]>([]);
  const [current, setCurrent] = useState(0);
  const touchStartX = useRef(0);
  const touchEndX = useRef(0);

  useEffect(() => {
    fetch(`${API}/banners?type=slider`)
      .then(r => r.json())
      .then(d => setBanners(Array.isArray(d) ? d : []))
      .catch(() => {});
  }, []);

  const next = useCallback(() => setCurrent(c => (c + 1) % banners.length), [banners.length]);
  const prev = useCallback(() => setCurrent(c => (c - 1 + banners.length) % banners.length), [banners.length]);

  useEffect(() => {
    if (banners.length <= 1) return;
    const t = setInterval(next, 5000);
    return () => clearInterval(t);
  }, [banners.length, next]);

  function handleTouchStart(e: React.TouchEvent) { touchStartX.current = e.touches[0].clientX; }
  function handleTouchEnd(e: React.TouchEvent) {
    touchEndX.current = e.changedTouches[0].clientX;
    const diff = touchStartX.current - touchEndX.current;
    if (Math.abs(diff) > 50) { if (diff > 0) next(); else prev(); }
  }

  if (!banners.length) {
    return (
      <Link href="/products" aria-label="Shop Clickit products" className="block w-full overflow-hidden" style={{ background: 'linear-gradient(135deg, #f0fdf4 0%, #dcfce7 50%, #f0fdf4 100%)' }}>
        <div className="mx-auto flex min-h-56 max-w-7xl items-center justify-between gap-4 px-5 py-8 sm:min-h-[340px] sm:px-12">
          <div className="max-w-lg">
            <span className="inline-flex items-center gap-1.5 bg-primary/10 text-primary text-xs font-bold px-3 py-1 rounded-full mb-4">
              <span className="w-1.5 h-1.5 rounded-full bg-primary" />
              Everyday essentials, delivered
            </span>
            <h1 className="text-3xl sm:text-5xl font-black leading-tight text-gray-900 tracking-tight">
              Convenience at<br className="hidden sm:block" /> your doorstep
            </h1>
            <p className="mt-3 text-gray-500 text-sm sm:text-base max-w-sm">Fresh groceries, daily essentials and more — delivered fast.</p>
            <span className="mt-6 inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-bold text-white shadow-sm">
              Shop now
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" /></svg>
            </span>
          </div>
          <Image src="/unnamed.webp" alt="Clickit" width={200} height={200} className="hidden sm:block h-40 w-40 lg:h-52 lg:w-52 shrink-0 rounded-3xl object-contain" />
        </div>
      </Link>
    );
  }

  const b = banners[current];

  return (
    <div
      className="relative w-full overflow-hidden bg-gray-900 select-none group"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div className="relative w-full" style={{ paddingBottom: 'clamp(180px, 42vw, 480px)' }}>
        {/* Slides */}
        {banners.map((banner, i) => (
          <div key={banner._id}
            className={`absolute inset-0 transition-opacity duration-700 ${i === current ? 'opacity-100 z-10' : 'opacity-0 z-0'}`}>
            <FadeImage src={banner.image} alt={banner.title} className="w-full h-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent sm:bg-gradient-to-r sm:from-black/65 sm:via-black/25 sm:to-transparent" />
          </div>
        ))}

        {/* Content */}
        <div className="absolute inset-0 z-20 flex items-end sm:items-center">
          <div className="w-full px-5 sm:px-10 lg:px-16 pb-12 sm:pb-0 max-w-7xl mx-auto">
            <div className="max-w-xl">
              <h2 className="text-2xl sm:text-4xl lg:text-5xl font-black text-white leading-tight drop-shadow-lg">
                {b.title}
              </h2>
              {b.link && (
                <Link href={b.link}
                  className="inline-flex items-center gap-2 bg-white text-primary font-bold px-5 sm:px-7 py-2.5 sm:py-3.5 rounded-xl hover:bg-primary-light transition-colors shadow-lg mt-4 sm:mt-6 text-sm">
                  Shop Now
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" /></svg>
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* Desktop prev/next arrows */}
        {banners.length > 1 && (
          <>
            <button onClick={prev}
              className="absolute left-4 top-1/2 -translate-y-1/2 z-30 hidden sm:flex w-10 h-10 items-center justify-center rounded-full bg-black/30 hover:bg-black/50 text-white backdrop-blur-sm transition-all opacity-0 group-hover:opacity-100">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 19l-7-7 7-7" /></svg>
            </button>
            <button onClick={next}
              className="absolute right-4 top-1/2 -translate-y-1/2 z-30 hidden sm:flex w-10 h-10 items-center justify-center rounded-full bg-black/30 hover:bg-black/50 text-white backdrop-blur-sm transition-all opacity-0 group-hover:opacity-100">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" /></svg>
            </button>
          </>
        )}

        {/* Compact mobile indicators; keep the larger dots for desktop. */}
        {banners.length > 1 && (
          <div className="absolute right-3 top-3 z-30 flex items-center gap-1.5 rounded-full border border-white/15 bg-black/30 px-2.5 py-2 backdrop-blur-md sm:bottom-6 sm:left-1/2 sm:right-auto sm:top-auto sm:-translate-x-1/2 sm:gap-2 sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
            {banners.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={`Show banner ${i + 1}`}
                aria-current={i === current ? 'true' : undefined}
                onClick={() => setCurrent(i)}
                className={`rounded-full transition-all ${i === current
                  ? 'h-1 w-5 bg-white sm:h-2 sm:w-7'
                  : 'h-1 w-3 bg-white/45 hover:bg-white/80 sm:h-2 sm:w-2'}`}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

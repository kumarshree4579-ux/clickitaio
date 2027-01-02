'use client';

const SUPPORT_URL = 'https://wa.me/message/WZCDJJSG3FH2M1';

export default function WhatsAppButton() {
  function openNativeScheme(url: string) {
    const fallbackTimer = window.setTimeout(() => {
      window.location.href = SUPPORT_URL;
    }, 1200);

    window.addEventListener('blur', () => window.clearTimeout(fallbackTimer), { once: true });
    window.location.href = url;
  }

  function openWhatsApp() {
    const userAgent = navigator.userAgent || '';
    const isAndroid = /Android/i.test(userAgent);
    const isIOS = /iPhone|iPad|iPod/i.test(userAgent);

    if (isAndroid) {
      const intentUrl =
        'intent://send?text=' +
        encodeURIComponent('Hi Clickit Support') +
        '#Intent;scheme=whatsapp;package=com.whatsapp;' +
        `S.browser_fallback_url=${encodeURIComponent(SUPPORT_URL)};end`;
      window.location.href = intentUrl;
      return;
    }

    if (isIOS) {
      openNativeScheme(
        'whatsapp://send?text=' + encodeURIComponent('Hi Clickit Support')
      );
      return;
    }

    openNativeScheme('whatsapp://send');
  }

  return (
    <button
      type="button"
      onClick={openWhatsApp}
      aria-label="Chat with Clickit Help & Support on WhatsApp"
      title="Clickit Help & Support"
      className="fixed bottom-[calc(74px+env(safe-area-inset-bottom))] right-4 z-[70] flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-[0_8px_24px_rgba(37,211,102,0.35)] ring-4 ring-white/80 transition-transform hover:scale-105 active:scale-95 sm:bottom-6 sm:right-6"
    >
      <svg
        viewBox="0 0 32 32"
        className="h-8 w-8"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M16.04 3C8.85 3 3 8.84 3 16.01c0 2.29.6 4.53 1.74 6.5L3 29l6.65-1.74a13 13 0 0 0 6.39 1.65h.01C23.24 28.91 29 23.06 29 15.9 29 8.84 23.24 3 16.04 3Zm7.58 18.2c-.32.9-1.88 1.72-2.58 1.83-.66.1-1.5.14-2.42-.15-.56-.17-1.28-.42-2.2-.82-3.87-1.67-6.39-5.58-6.58-5.84-.19-.26-1.57-2.09-1.57-3.98 0-1.89.99-2.82 1.34-3.21.35-.38.77-.48 1.03-.48.26 0 .51.01.74.03.24.01.56-.09.88.67.32.77 1.09 2.66 1.18 2.85.1.19.16.42.03.67-.12.26-.19.42-.38.64-.19.22-.4.49-.57.66-.19.19-.39.39-.17.77.22.38.98 1.62 2.11 2.62 1.45 1.29 2.67 1.69 3.05 1.88.38.19.61.16.83-.1.22-.26.96-1.12 1.22-1.5.26-.38.51-.32.87-.19.35.13 2.24 1.06 2.62 1.25.38.19.64.29.74.45.1.16.1.93-.22 1.83Z" />
      </svg>
    </button>
  );
}

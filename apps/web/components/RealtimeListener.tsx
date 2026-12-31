'use client';

import { useEffect, useRef, useState } from 'react';
import {
  enableWebPushForCurrentDevice,
  hasActiveWebPushSubscription,
  isWebPushSupported,
} from '../lib/webPush';

interface LiveNotification {
  title: string;
  message: string;
  tag: string;
}

const SEEN_STORAGE_KEY = 'clickit_seen_notifications';
const PROMPT_DISMISSED_KEY = 'clickit_push_prompt_dismissed';

function loadSeenTags(): Set<string> {
  try {
    const raw = sessionStorage.getItem(SEEN_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? new Set(parsed.filter((item): item is string => typeof item === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

function saveSeenTags(tags: Set<string>): void {
  try {
    const recent = [...tags].slice(-50);
    sessionStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(recent));
  } catch {
    // ignore storage errors in private browsing
  }
}

async function showBrowserNotification(title: string, body: string, tag?: string): Promise<void> {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    // In APK WebView the Notification constructor is bridged to native — use it directly.
    // In real browsers prefer ServiceWorker so it works in background.
    const isWebView = !('serviceWorker' in navigator) || navigator.userAgent.includes('wv');
    if (!isWebView && 'serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration('/');
      if (registration) {
        await registration.showNotification(title, { body, tag, icon: '/unnamed.webp' });
        return;
      }
    }
    new Notification(title, { body, tag, icon: '/unnamed.webp' });
  } catch {
    // Some mobile browsers forbid window.Notification outside ServiceWorkerRegistration
  }
}

export default function RealtimeListener() {
  const esRef = useRef<EventSource | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCheckIsoRef = useRef<string>('');
  const seenTagsRef = useRef<Set<string>>(new Set());

  const [toast, setToast] = useState<LiveNotification | null>(null);
  const [showPermissionPrompt, setShowPermissionPrompt] = useState(false);
  const [enablingPush, setEnablingPush] = useState(false);

  useEffect(() => {
    lastCheckIsoRef.current = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    seenTagsRef.current = loadSeenTags();
    let cancelled = false;
    let retryCount = 0;

    function presentMarketingNotification(item: { title?: unknown; message?: unknown; tag?: unknown }) {
      const title = typeof item.title === 'string' && item.title.trim() ? item.title.trim() : 'Clickit Update';
      const message = typeof item.message === 'string' ? item.message.trim() : '';
      const tag = typeof item.tag === 'string' && item.tag.trim() ? item.tag.trim() : `${title}::${message}`;
      if (!message || seenTagsRef.current.has(tag)) return;

      seenTagsRef.current.add(tag);
      saveSeenTags(seenTagsRef.current);

      setToast({ title, message, tag });
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => {
        setToast(current => (current?.tag === tag ? null : current));
      }, 10000);

      void hasActiveWebPushSubscription()
        .then(subscribed => {
          if (!subscribed) {
            return showBrowserNotification(title, message, tag);
          }
          return undefined;
        })
        .catch(() => {
          // ignore notification check errors
        });
    }

    async function fetchRecentBroadcasts() {
      if (document.visibilityState === 'hidden') return;
      try {
        const res = await fetch(
          `/api/notifications/recent?since=${encodeURIComponent(lastCheckIsoRef.current)}`,
          { cache: 'no-store' },
        );
        if (!res.ok) return;
        const data = (await res.json().catch(() => ({}))) as {
          notifications?: Array<{ title?: string; message?: string; tag?: string; at?: string }>;
        };
        const list = Array.isArray(data.notifications) ? data.notifications : [];
        if (list.length) {
          const newestAt = list[list.length - 1]?.at;
          if (newestAt) lastCheckIsoRef.current = newestAt;
          list.forEach(presentMarketingNotification);
        }
      } catch {
        // ignore transient network errors while polling
      }
    }

    function connectSSE() {
      const token = localStorage.getItem('token');
      const sseUrl = token
        ? `${window.location.origin}/api/stream?token=${encodeURIComponent(token)}`
        : `${window.location.origin}/api/stream`;

      if (esRef.current) {
        esRef.current.close();
        esRef.current = null;
      }

      const es = new EventSource(sseUrl);
      esRef.current = es;

      es.onopen = () => {
        retryCount = 0;
      };

      es.addEventListener('order_status_update', (e: MessageEvent) => {
        try {
          const order = JSON.parse(e.data) as { orderNumber?: string; status?: string };
          const statusStr = (order.status || 'updated').replace(/_/g, ' ');
          const title = 'Order Update';
          const body = `Your order #${order.orderNumber || ''} is now ${statusStr}!`;
          const tag = `order-${order.orderNumber}-${order.status}`;
          setToast({ title, message: body, tag });
          void showBrowserNotification(title, body, tag);
        } catch {
          // ignore malformed SSE event
        }
      });

      es.addEventListener('marketing', (e: MessageEvent) => {
        try {
          const data = JSON.parse(e.data) as { title?: string; message?: string; tag?: string; at?: string };
          if (data.at) lastCheckIsoRef.current = data.at;
          presentMarketingNotification(data);
        } catch {
          // ignore malformed SSE event
        }
      });

      es.onerror = () => {
        es.close();
        esRef.current = null;
        if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
        if (cancelled) return;
        const backoff = Math.min(5000 * Math.pow(2, retryCount), 60000);
        retryCount += 1;
        reconnectTimeoutRef.current = setTimeout(connectSSE, backoff);
      };
    }

    function syncWebPushIfGranted() {
      if (!isWebPushSupported()) {
        // APK WebView — show the soft prompt so the user opts in deliberately.
        // Never auto-request; that would fire a system dialog on every open.
        if ('Notification' in window && Notification.permission === 'default') {
          let dismissed = false;
          try { dismissed = localStorage.getItem(PROMPT_DISMISSED_KEY) === 'true'; } catch { dismissed = false; }
          if (!dismissed && !cancelled) setShowPermissionPrompt(true);
        }
        return;
      }
      if (Notification.permission === 'granted') {
        void enableWebPushForCurrentDevice().catch(error => {
          console.error('Could not sync browser push subscription:', error);
        });
        return;
      }
      if (Notification.permission === 'default') {
        let dismissed = false;
        try {
          dismissed = localStorage.getItem(PROMPT_DISMISSED_KEY) === 'true';
        } catch {
          dismissed = false;
        }
        if (!dismissed && !cancelled) {
          setShowPermissionPrompt(true);
        }
      }
    }

    const initTimer = setTimeout(() => {
      if (cancelled) return;
      syncWebPushIfGranted();
      connectSSE();
      void fetchRecentBroadcasts();
    }, 0);

    const pollInterval = setInterval(() => {
      void fetchRecentBroadcasts();
    }, 30000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void fetchRecentBroadcasts();
      }
    };

    const handleAuthOrStorage = (e?: Event) => {
      if (e && e.type === 'storage' && (e as StorageEvent).key !== 'token') return;
      connectSSE();
      if (isWebPushSupported() && Notification.permission === 'granted') {
        void enableWebPushForCurrentDevice().catch(() => {});
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleVisibility);
    window.addEventListener('storage', handleAuthOrStorage);
    window.addEventListener('clickit:auth-changed', handleAuthOrStorage);

    return () => {
      cancelled = true;
      clearTimeout(initTimer);
      clearInterval(pollInterval);
      if (esRef.current) esRef.current.close();
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleVisibility);
      window.removeEventListener('storage', handleAuthOrStorage);
      window.removeEventListener('clickit:auth-changed', handleAuthOrStorage);
    };
  }, []);

  async function handleEnableClick() {
    setEnablingPush(true);
    try {
      // In APK WebView there's no real service worker, so call requestPermission
      // directly — this triggers the native Android permission dialog via the JS bridge.
      if (!isWebPushSupported()) {
        const result = await Notification.requestPermission();
        setShowPermissionPrompt(false);
        if (result !== 'granted') {
          try { localStorage.setItem(PROMPT_DISMISSED_KEY, 'true'); } catch { /* ignore */ }
        }
        return;
      }
      const enabled = await enableWebPushForCurrentDevice();
      setShowPermissionPrompt(false);
      if (!enabled) {
        try { localStorage.setItem(PROMPT_DISMISSED_KEY, 'true'); } catch { /* ignore */ }
      }
    } catch (error) {
      console.error('Could not enable notifications:', error);
      setShowPermissionPrompt(false);
    } finally {
      setEnablingPush(false);
    }
  }

  function handleDismissPrompt() {
    setShowPermissionPrompt(false);
    try {
      localStorage.setItem(PROMPT_DISMISSED_KEY, 'true');
    } catch {
      // ignore storage errors
    }
  }

  return (
    <>
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-4 right-4 z-[9998] w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-emerald-200 bg-white p-4 shadow-xl"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-gray-900">{toast.title}</p>
              <p className="mt-1 text-xs leading-5 text-gray-600">{toast.message}</p>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="shrink-0 rounded-lg px-2 py-1 text-xs font-semibold text-gray-400 hover:bg-gray-100 hover:text-gray-600"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {showPermissionPrompt && !toast && (
        <div className="fixed bottom-20 right-4 z-[9997] w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-gray-200 bg-white p-3.5 shadow-lg sm:bottom-5">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold text-gray-900">Get order &amp; offer alerts</p>
              <p className="mt-0.5 text-[11px] text-gray-500">Allow notifications for live delivery updates and deals.</p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={handleDismissPrompt}
                className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-gray-500 hover:bg-gray-100"
              >
                Later
              </button>
              <button
                type="button"
                disabled={enablingPush}
                onClick={() => { void handleEnableClick(); }}
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {enablingPush ? 'Enabling...' : 'Allow'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

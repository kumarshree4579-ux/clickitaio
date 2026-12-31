'use client';
import { useState, useEffect, useRef, useCallback, useSyncExternalStore, Suspense } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { showAlert } from '@ecom/shared/dialog';
import Sidebar from '../../components/Sidebar';
import PageLoader from '../../components/PageLoader';
import ImageGuidePanel from '../../components/ImageGuide';
import WebPushEnrollmentOnLoad from './WebPushEnrollmentOnLoad';
import { apiFetch } from '../../lib/apiFetch';
import API from '../../lib/api';
import {
  canAccessDashboardPath,
  clearAdminSession,
  getRoleLabel,
  getStoredAdminUser,
  isAdminRole,
  type AdminUser,
} from '../../lib/auth';

interface IncomingOrder {
  _id: string;
  orderNumber: string;
  status: string;
  total: number;
  items: { name: string; qty: number; price: number; image?: string }[];
  paymentMethod: string;
  address?: { name?: string; phone?: string; city?: string };
  customer?: { name?: string; email?: string };
  createdAt: string;
}

type SoundType = 'beep' | 'chime' | 'bell' | 'urgent' | 'none';
const RINGTONE_ENABLED_KEY = 'admin-ringtone-enabled';
const RINGTONE_EVENT = 'admin:ringtone-pref-changed';

type WindowWithWebkitAudio = Window & {
  webkitAudioContext?: typeof AudioContext;
};

function subscribeRingtonePref(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('storage', callback);
  window.addEventListener(RINGTONE_EVENT, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(RINGTONE_EVENT, callback);
  };
}

function getRingtonePrefSnapshot(): boolean {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem(RINGTONE_ENABLED_KEY) === 'true';
}

function clampDuration(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 3) return 30;
  return Math.min(30, Math.round(n));
}

async function playNotificationSound(
  ctxRef: React.MutableRefObject<AudioContext | null>,
  gainRef: React.MutableRefObject<GainNode | null>,
  soundType: SoundType = 'beep',
  duration = 10,
): Promise<boolean> {
  if (soundType === 'none') return false;
  try {
    const AudioContextCtor =
      window.AudioContext || (window as WindowWithWebkitAudio).webkitAudioContext;
    if (!AudioContextCtor) return false;
    if (!ctxRef.current || ctxRef.current.state === 'closed') {
      ctxRef.current = new AudioContextCtor();
    }
    const ctx = ctxRef.current;
    await ctx.resume();
    if (gainRef.current) {
      try {
        gainRef.current.disconnect();
      } catch {}
    }
    const gainNode = ctx.createGain();
    gainRef.current = gainNode;
    gainNode.connect(ctx.destination);

    let time = ctx.currentTime;
    const endTime = ctx.currentTime + duration;
    gainNode.gain.setValueAtTime(0, ctx.currentTime);

    if (soundType === 'beep') {
      while (time < endTime) {
        for (let i = 0; i < 3 && time < endTime; i++) {
          const osc = ctx.createOscillator();
          osc.connect(gainNode);
          osc.type = 'square';
          osc.frequency.setValueAtTime(i === 1 ? 1200 : 880, time);
          gainNode.gain.setValueAtTime(0.4, time);
          gainNode.gain.exponentialRampToValueAtTime(0.01, time + 0.15);
          osc.start(time);
          osc.stop(time + 0.15);
          time += 0.25;
        }
        time += 0.8;
      }
    } else if (soundType === 'chime') {
      while (time < endTime) {
        const osc1 = ctx.createOscillator();
        osc1.connect(gainNode);
        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(523, time);
        gainNode.gain.setValueAtTime(0.3, time);
        gainNode.gain.exponentialRampToValueAtTime(0.01, time + 0.3);
        osc1.start(time);
        osc1.stop(time + 0.3);

        const osc2 = ctx.createOscillator();
        osc2.connect(gainNode);
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(659, time + 0.2);
        gainNode.gain.setValueAtTime(0.3, time + 0.2);
        gainNode.gain.exponentialRampToValueAtTime(0.01, time + 0.5);
        osc2.start(time + 0.2);
        osc2.stop(time + 0.5);
        time += 1.5;
      }
    } else if (soundType === 'bell') {
      while (time < endTime) {
        const osc = ctx.createOscillator();
        osc.connect(gainNode);
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1400, time);
        osc.frequency.exponentialRampToValueAtTime(800, time + 0.5);
        gainNode.gain.setValueAtTime(0.5, time);
        gainNode.gain.exponentialRampToValueAtTime(0.01, time + 0.6);
        osc.start(time);
        osc.stop(time + 0.6);
        time += 1.2;
      }
    } else if (soundType === 'urgent') {
      while (time < endTime) {
        for (let i = 0; i < 6 && time < endTime; i++) {
          const osc = ctx.createOscillator();
          osc.connect(gainNode);
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(i % 2 === 0 ? 1000 : 600, time);
          gainNode.gain.setValueAtTime(0.35, time);
          gainNode.gain.exponentialRampToValueAtTime(0.01, time + 0.1);
          osc.start(time);
          osc.stop(time + 0.1);
          time += 0.12;
        }
        time += 0.6;
      }
    }

    setTimeout(() => {
      if (gainRef.current === gainNode) {
        try {
          gainNode.disconnect();
        } catch {}
        gainRef.current = null;
      }
    }, (duration + 1) * 1000);
    return true;
  } catch (error) {
    console.error('Could not play the new-order ringtone:', error);
    return false;
  }
}

function stopSound(
  ctxRef: React.MutableRefObject<AudioContext | null>,
  gainRef: React.MutableRefObject<GainNode | null>,
) {
  if (gainRef.current) {
    try {
      const currentTime = ctxRef.current?.currentTime || 0;
      gainRef.current.gain.cancelScheduledValues(currentTime);
      gainRef.current.gain.setValueAtTime(0, currentTime);
      gainRef.current.disconnect();
    } catch {}
    gainRef.current = null;
  }
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState<AdminUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [pendingOrders, setPendingOrders] = useState<IncomingOrder[]>([]);
  const [countdownByOrder, setCountdownByOrder] = useState<Record<string, number>>({});
  const [accepting, setAccepting] = useState(false);
  const [alertSettings, setAlertSettings] = useState<{ sound: SoundType; duration: number }>({
    sound: 'beep',
    duration: 30,
  });
  const [tokenVersion, setTokenVersion] = useState(0);
  const ringtoneEnabled = useSyncExternalStore(
    subscribeRingtonePref,
    getRingtonePrefSnapshot,
    () => false,
  );
  const [ringtoneError, setRingtoneError] = useState('');
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const soundGainRef = useRef<GainNode | null>(null);
  const alertSettingsRef = useRef(alertSettings);
  const queuedOrderIdsRef = useRef(new Set<string>());
  const alertedOrderIdsRef = useRef(new Set<string>());

  const currentOrder = pendingOrders[0] || null;
  const countdown = currentOrder
    ? (countdownByOrder[currentOrder._id] ?? alertSettings.duration)
    : alertSettings.duration;

  useEffect(() => {
    alertSettingsRef.current = alertSettings;
  }, [alertSettings]);

  const showNativeOrderAlert = useCallback((order: IncomingOrder) => {
    if (alertSettingsRef.current.sound === 'none') return;
    type NativeShellWindow = Window & {
      __clickitAdminNative?: boolean;
      ReactNativeWebView?: { postMessage(message: string): void };
    };
    const nativeWindow = window as NativeShellWindow;
    if (!nativeWindow.__clickitAdminNative || !nativeWindow.ReactNativeWebView) return;
    nativeWindow.ReactNativeWebView.postMessage(JSON.stringify({
      type: 'SHOW_NOTIFICATION',
      title: 'New order received',
      body: `Order #${order.orderNumber} - ₹${order.total?.toLocaleString('en-IN')}`,
      tag: `new-order-${order._id}`,
      url: `/dashboard/orders?newOrderId=${encodeURIComponent(order._id)}`,
    }));
  }, []);

  // Validate session & role on mount
  useEffect(() => {
    let active = true;
    const stored = getStoredAdminUser();
    if (stored) {
      Promise.resolve().then(() => {
        if (active) setCurrentUser(stored);
      });
    }

    async function verifySession() {
      const token = localStorage.getItem('token');
      const refreshToken = localStorage.getItem('refreshToken');
      if (!token && !refreshToken) {
        clearAdminSession();
        if (active) {
          setAuthChecked(true);
          router.replace('/login');
        }
        return;
      }

      try {
        const sessionCheckUrl = refreshToken
          ? `/auth/me?refreshToken=${encodeURIComponent(refreshToken)}`
          : '/auth/me';
        const res = await apiFetch(sessionCheckUrl);
        if (!res.ok) {
          clearAdminSession();
          if (active) {
            setCurrentUser(null);
            setAuthChecked(true);
            router.replace('/login');
          }
          return;
        }
        const user = (await res.json()) as AdminUser;
        if (!isAdminRole(user.role)) {
          clearAdminSession();
          if (active) {
            setCurrentUser(null);
            setAuthChecked(true);
            router.replace('/login');
          }
          return;
        }
        localStorage.setItem('user', JSON.stringify(user));
        window.dispatchEvent(new CustomEvent('admin:user_updated', { detail: user }));
        if (active) {
          setCurrentUser(user);
          setAuthChecked(true);
        }
      } catch {
        if (active) setAuthChecked(true);
      }
    }

    void verifySession();
    return () => {
      active = false;
    };
  }, [router]);

  // Recheck the backend session periodically and whenever the app is foregrounded.
  useEffect(() => {
    let active = true;

    const checkBackendSession = async () => {
      const refreshToken = localStorage.getItem('refreshToken');
      if (!refreshToken) {
        clearAdminSession();
        if (active) router.replace('/login');
        return;
      }

      try {
        const res = await apiFetch(
          `/auth/me?refreshToken=${encodeURIComponent(refreshToken)}`,
        );
        if (!res.ok) {
          clearAdminSession();
          if (active) router.replace('/login');
        }
      } catch (error) {
        // Preserve the session during temporary network failures.
        console.warn('Could not check the backend admin session:', error);
      }
    };

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void checkBackendSession();
    }, 60 * 1000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') void checkBackendSession();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      active = false;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [router]);

  const queueOrder = useCallback((order: IncomingOrder, playAlert = true) => {
    if (!order?._id) return;
    const isNewOrder = !queuedOrderIdsRef.current.has(order._id);
    if (isNewOrder) {
      queuedOrderIdsRef.current.add(order._id);
      setPendingOrders(prev => [...prev, order]);
    }

    if (playAlert && !alertedOrderIdsRef.current.has(order._id)) {
      alertedOrderIdsRef.current.add(order._id);
      showNativeOrderAlert(order);
      void playNotificationSound(
        audioCtxRef,
        soundGainRef,
        alertSettingsRef.current.sound,
        alertSettingsRef.current.duration,
      );
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate([600, 250, 600, 250, 600]);
      }
    }
  }, [showNativeOrderAlert]);

  useEffect(() => {
    return () => {
      stopSound(audioCtxRef, soundGainRef);
      if (audioCtxRef.current) {
        void audioCtxRef.current.close();
        audioCtxRef.current = null;
      }
    };
  }, []);

  async function enableRingtone() {
    const { sound } = alertSettingsRef.current;
    if (sound === 'none') {
      setRingtoneError('Order alert sound is turned off in Store Settings.');
      return;
    }
    const enabled = await playNotificationSound(audioCtxRef, soundGainRef, sound, 2);
    if (enabled) {
      localStorage.setItem(RINGTONE_ENABLED_KEY, 'true');
      window.dispatchEvent(new Event(RINGTONE_EVENT));
      setRingtoneError('');
    } else {
      setRingtoneError('Allow audio playback in your browser to hear new-order alerts.');
    }
  }

  // Fetch alert settings and refresh when updated in Settings
  useEffect(() => {
    const loadAlertSettings = () => {
      fetch(`${API}/settings/public`)
        .then(r => (r.ok ? r.json() : null))
        .then(data => {
          if (!data) return;
          setAlertSettings(prev => ({
            sound: (['beep', 'chime', 'bell', 'urgent', 'none'] as SoundType[]).includes(data.orderAlertSound)
              ? data.orderAlertSound
              : prev.sound,
            duration: clampDuration(data.orderAlertDuration ?? prev.duration),
          }));
        })
        .catch(() => {});
    };

    loadAlertSettings();
    window.addEventListener('admin:settings_updated', loadAlertSettings);
    return () => window.removeEventListener('admin:settings_updated', loadAlertSettings);
  }, []);

  const canHandleOrders = currentUser?.role === 'super_admin' || currentUser?.role === 'order_manager';

  // Re-trigger SSE connection when token refreshes
  useEffect(() => {
    const handleRefresh = () => setTokenVersion(v => v + 1);
    window.addEventListener('admin:token_refreshed', handleRefresh);
    return () => window.removeEventListener('admin:token_refreshed', handleRefresh);
  }, []);

  // Register Expo push token when running inside Clickit Admin APK shell
  useEffect(() => {
    if (!canHandleOrders) return;

    type WindowWithExpoBridge = Window & { __clickitAdminExpoPushToken?: string };
    const registerExpoToken = (expoToken: unknown) => {
      if (
        typeof expoToken !== 'string'
        || !/^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/.test(expoToken)
      ) return;
      void apiFetch('/notifications/push-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: expoToken, platform: 'apk' }),
      }).catch(error => {
        console.error('Could not register Admin APK push token:', error);
      });
    };

    const existingToken = (window as WindowWithExpoBridge).__clickitAdminExpoPushToken;
    if (existingToken) registerExpoToken(existingToken);

    const handleExpoToken = (event: Event) => {
      const detail = (event as CustomEvent<{ token?: string }>).detail;
      registerExpoToken(detail?.token);
    };
    window.addEventListener('clickit:expo-push-token', handleExpoToken);
    return () => window.removeEventListener('clickit:expo-push-token', handleExpoToken);
  }, [canHandleOrders, tokenVersion]);

  const acceptOrder = useCallback(async (orderId: string) => {
    setAccepting(true);
    stopSound(audioCtxRef, soundGainRef);
    try {
      const response = await apiFetch(`/orders/${orderId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'accepted', note: 'Your order has been accepted by the store.' }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || `Could not accept order (HTTP ${response.status}).`);
      }
      setPendingOrders(prev => prev.filter(o => o._id !== orderId));
      window.dispatchEvent(
        new CustomEvent('admin:order_status_update', { detail: { _id: orderId, status: 'accepted' } }),
      );
    } catch (error) {
      queuedOrderIdsRef.current.delete(orderId);
      alertedOrderIdsRef.current.delete(orderId);
      void showAlert(
        error instanceof Error ? error.message : 'Could not accept order. Please accept it manually.',
        'Order accept failed',
      );
    } finally {
      setAccepting(false);
    }
  }, []);

  // Countdown timer for current order
  useEffect(() => {
    if (!currentOrder) {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    const orderId = currentOrder._id;
    const duration = alertSettings.duration;
    timerRef.current = setInterval(() => {
      setCountdownByOrder(prev => {
        const currentCount = prev[orderId] ?? duration;
        if (currentCount <= 1) {
          if (timerRef.current) {
            clearInterval(timerRef.current);
            timerRef.current = null;
          }
          void acceptOrder(orderId);
          return { ...prev, [orderId]: duration };
        }
        return { ...prev, [orderId]: currentCount - 1 };
      });
    }, 1000);

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [currentOrder, alertSettings.duration, acceptOrder]);

  // SSE connection + pending orders polling (only for order-handling roles)
  useEffect(() => {
    if (!canHandleOrders) return;
    const t = localStorage.getItem('token');
    if (!t) return;

    const es = new EventSource(`${API}/stream?token=${encodeURIComponent(t)}`);
    const targetOrderId = new URLSearchParams(window.location.search).get('newOrderId');
    const dashboardOpenedAt = Date.now();

    let checkingPendingOrders = false;
    const loadPendingOrders = async () => {
      if (checkingPendingOrders) return;
      checkingPendingOrders = true;
      try {
        const response = await apiFetch('/orders?limit=20&status=pending,received,confirmed');
        if (!response.ok) throw new Error('Could not check for pending orders.');
        const data = (await response.json()) as { items?: IncomingOrder[] };
        const orders = Array.isArray(data.items) ? data.items : [];
        for (const order of orders) {
          const createdAt = new Date(order.createdAt).getTime();
          const arrivedDuringSession = Number.isFinite(createdAt) && createdAt >= dashboardOpenedAt;
          if (!arrivedDuringSession && order._id !== targetOrderId) {
            queuedOrderIdsRef.current.add(order._id);
          } else {
            queueOrder(order, arrivedDuringSession);
          }
        }
      } catch (error) {
        console.error('Could not refresh pending order alerts:', error);
      } finally {
        checkingPendingOrders = false;
      }
    };

    void loadPendingOrders();
    const pendingOrderPoll = window.setInterval(() => void loadPendingOrders(), 5000);
    const refreshPendingOrders = () => {
      if (document.visibilityState === 'visible') void loadPendingOrders();
    };
    document.addEventListener('visibilitychange', refreshPendingOrders);

    if (targetOrderId) {
      void apiFetch(`/orders/${encodeURIComponent(targetOrderId)}`)
        .then(async response => {
          if (!response.ok) throw new Error('Could not load the order from this notification.');
          const order = (await response.json()) as IncomingOrder;
          if (['pending', 'received', 'confirmed'].includes(order.status)) {
            const createdAt = new Date(order.createdAt).getTime();
            const isRecent =
              Number.isFinite(createdAt) && createdAt >= Date.now() - alertSettingsRef.current.duration * 1000;
            queueOrder(order, isRecent);
          }
        })
        .catch(error => {
          console.error('Could not open the order from its notification:', error);
        });
    }

    es.addEventListener('new_order', e => {
      try {
        const order = JSON.parse((e as MessageEvent<string>).data) as IncomingOrder;
        queueOrder(order);
        void (async () => {
          if (!('Notification' in window) || Notification.permission !== 'granted') return;
          const registration = await navigator.serviceWorker.getRegistration('/');
          const subscription = await registration?.pushManager.getSubscription();
          if (subscription) return;

          new Notification('New Order Received!', {
            body: `Order #${order.orderNumber} — ₹${order.total?.toLocaleString('en-IN')}`,
            tag: `new-order-${order._id}`,
            silent: false,
          });
        })().catch(error => {
          console.error('Could not show the new-order notification:', error);
        });
        window.dispatchEvent(new CustomEvent('admin:new_order', { detail: order }));
      } catch (error) {
        console.error('Could not process the new-order event:', error);
      }
    });

    es.addEventListener('order_status_update', e => {
      try {
        const data = JSON.parse((e as MessageEvent<string>).data) as unknown;
        window.dispatchEvent(new CustomEvent('admin:order_status_update', { detail: data }));
      } catch (error) {
        console.error('Could not process the order status event:', error);
      }
    });

    es.onerror = () => {
      // Trigger apiFetch check so expired access tokens refresh and emit admin:token_refreshed
      void apiFetch('/auth/me').catch(() => {});
    };

    return () => {
      es.close();
      window.clearInterval(pendingOrderPoll);
      document.removeEventListener('visibilitychange', refreshPendingOrders);
      stopSound(audioCtxRef, soundGainRef);
    };
  }, [canHandleOrders, queueOrder, tokenVersion]);

  function handleAccept() {
    if (currentOrder) void acceptOrder(currentOrder._id);
  }

  function handleDismiss() {
    stopSound(audioCtxRef, soundGainRef);
    if (currentOrder) {
      setPendingOrders(prev => prev.filter(order => order._id !== currentOrder._id));
    }
  }

  const hasRouteAccess = currentUser ? canAccessDashboardPath(currentUser.role, pathname) : true;

  return (
    <div className="flex h-screen overflow-hidden bg-slate-100 relative">
      {/* Route change progress bar */}
      <PageLoader />
      {canHandleOrders && <WebPushEnrollmentOnLoad />}

      {/* New Order Accept Modal */}
      {canHandleOrders && currentOrder && (
        <div className="fixed inset-0 z-[200] flex items-stretch justify-center p-0 sm:items-center sm:p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />

          <div className="relative flex min-h-dvh w-full max-w-md flex-col overflow-y-auto bg-gradient-to-b from-emerald-950 via-emerald-900 to-slate-950 shadow-2xl animate-in zoom-in-95 fade-in duration-200 sm:min-h-0 sm:rounded-2xl">
            <div className="h-1.5 shrink-0 bg-white/10">
              <div
                className="h-full bg-emerald-300 transition-all duration-1000 ease-linear rounded-r-full"
                style={{ width: `${(countdown / alertSettings.duration) * 100}%` }}
              />
            </div>

            <div className="bg-emerald-950/50 px-6 pt-10 pb-6 flex items-center justify-between text-white sm:pt-8">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 bg-white/10 border border-white/15 rounded-full flex items-center justify-center animate-pulse">
                  <svg className="w-6 h-6 text-emerald-200" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106a1.125 1.125 0 00-1.173.417l-.97 1.293a1.125 1.125 0 01-1.204.41 12.035 12.035 0 01-7.224-7.224 1.125 1.125 0 01.41-1.204l1.293-.97c.363-.272.536-.731.417-1.173L6.918 3.057a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.455V6.75z" />
                  </svg>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-200">Incoming order</p>
                  <h3 className="mt-1 font-bold text-white text-xl">#{currentOrder.orderNumber}</h3>
                </div>
              </div>
              <div className="flex flex-col items-center">
                <div className="w-12 h-12 rounded-full border-2 border-emerald-200/60 bg-white/10 flex items-center justify-center">
                  <span className="text-lg font-black text-white">{countdown}</span>
                </div>
                <span className="text-[9px] text-white/60 mt-1">auto-accept</span>
              </div>
            </div>

            <div className="mx-4 my-5 rounded-2xl bg-white px-5 py-4 shadow-xl space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 bg-indigo-100 text-indigo-600 rounded-full flex items-center justify-center text-xs font-bold">
                    {(currentOrder.customer?.name || currentOrder.address?.name || '?')[0].toUpperCase()}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-gray-800">{currentOrder.customer?.name || currentOrder.address?.name || 'Customer'}</p>
                    <p className="text-[11px] text-gray-400">{currentOrder.address?.phone || currentOrder.customer?.email || ''}</p>
                  </div>
                </div>
                <span className={`text-[10px] font-bold uppercase px-2 py-1 rounded-full ${currentOrder.paymentMethod === 'cod' ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>
                  {currentOrder.paymentMethod === 'cod' ? 'COD' : 'PAID'}
                </span>
              </div>

              <div className="bg-gray-50 rounded-xl p-3 space-y-2 max-h-36 overflow-y-auto">
                {currentOrder.items.slice(0, 5).map((item, i) => (
                  <div key={i} className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <span className="text-[10px] font-bold text-gray-400 bg-white rounded px-1.5 py-0.5 border">{item.qty}x</span>
                      <span className="text-gray-700 truncate">{item.name}</span>
                    </div>
                    <span className="font-semibold text-gray-800 shrink-0 ml-2">₹{(item.price * item.qty).toLocaleString('en-IN')}</span>
                  </div>
                ))}
                {currentOrder.items.length > 5 && (
                  <p className="text-xs text-gray-400 text-center">+{currentOrder.items.length - 5} more items</p>
                )}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                <span className="text-sm text-gray-500 font-medium">Order Total</span>
                <span className="text-xl font-black text-gray-900">₹{currentOrder.total?.toLocaleString('en-IN')}</span>
              </div>
            </div>

            <div className="mt-auto px-5 pb-8 pt-2 flex flex-col-reverse gap-3 sm:flex-row sm:pb-5">
              <button
                onClick={handleDismiss}
                className="min-h-12 flex-1 py-3 rounded-xl border border-white/20 text-white/80 font-semibold text-sm hover:bg-white/10 transition-colors"
              >
                Dismiss alert
              </button>
              <button
                onClick={handleAccept}
                disabled={accepting}
                className="min-h-14 flex-[2] py-3 rounded-xl bg-emerald-300 hover:bg-emerald-200 text-emerald-950 font-bold text-base transition-colors disabled:opacity-50 flex items-center justify-center gap-2 shadow-lg shadow-black/20"
              >
                {accepting ? (
                  <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg>
                ) : (
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" /></svg>
                )}
                {accepting ? 'Accepting order...' : 'Accept order'}
              </button>
            </div>

            {pendingOrders.length > 1 && (
              <div className="px-5 pb-4 -mt-2">
                <p className="text-xs text-center text-white/55">{pendingOrders.length - 1} more order{pendingOrders.length === 2 ? '' : 's'} waiting</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-20 bg-black/50 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Sidebar */}
      <div className={`fixed inset-y-0 left-0 z-30 transform transition-transform duration-200 lg:static lg:translate-x-0 h-full flex-shrink-0 flex ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <Suspense fallback={<div className="w-[304px] bg-white border-r border-gray-200 h-full shadow-sm" />}>
          <Sidebar onClose={() => setSidebarOpen(false)} userRole={currentUser?.role ?? null} />
        </Suspense>
      </div>

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Topbar */}
        <header className="h-16 bg-white border-b border-slate-200 flex items-center px-4 sm:px-6 shrink-0 gap-3 z-10">
          <button
            type="button"
            aria-label="Open navigation"
            onClick={() => setSidebarOpen(true)}
            className="lg:hidden p-2 rounded-lg text-slate-500 hover:bg-slate-100 transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>

          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Image src="/unnamed.webp" alt="" width={32} height={32} className="h-8 w-8 rounded-lg object-contain" />
            <span className="truncate text-sm font-bold text-slate-700">Clickit Admin</span>
          </div>

          {canHandleOrders && (
            <div className="flex flex-col items-end shrink-0">
              <button
                type="button"
                onClick={enableRingtone}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                {ringtoneEnabled ? '🔔 Test' : '🔔 Enable'}
              </button>
              {ringtoneError && (
                <p role="alert" className="mt-1 w-28 text-right text-[10px] text-red-600 leading-tight">
                  {ringtoneError}
                </p>
              )}
            </div>
          )}

          <ImageGuidePanel />

          <div className="flex items-center gap-2.5">
            <div className="text-right hidden sm:block">
              <p className="text-xs font-semibold text-slate-700">
                {currentUser?.name || currentUser?.email || 'Admin'}
              </p>
              <p className="text-[10px] text-slate-400">
                {getRoleLabel(currentUser?.role)}
              </p>
            </div>
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center">
              <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto relative">
          {!authChecked && !currentUser ? (
            <div className="flex items-center justify-center h-64">
              <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : !hasRouteAccess ? (
            <div className="flex flex-col items-center justify-center h-full text-center p-8">
              <div className="w-16 h-16 bg-red-50 text-red-500 rounded-2xl flex items-center justify-center text-2xl mb-4">🔒</div>
              <h1 className="text-xl font-bold text-gray-900 mb-2">Access Denied</h1>
              <p className="text-gray-500 max-w-sm mb-5">Your role ({getRoleLabel(currentUser?.role)}) does not have permission to view this section.</p>
              <Link href="/dashboard" className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-700">
                Back to Dashboard
              </Link>
            </div>
          ) : (
            <Suspense fallback={<div className="flex items-center justify-center h-64"><div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" /></div>}>
              {children}
            </Suspense>
          )}
        </main>
      </div>
    </div>
  );
}

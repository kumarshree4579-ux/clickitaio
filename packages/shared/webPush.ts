export type WebPushFetch = (endpoint: string, options?: RequestInit) => Promise<Response>;

export function isNativeAdminShell(): boolean {
  return typeof window !== 'undefined'
    && Boolean((window as Window & { __clickitAdminNative?: boolean }).__clickitAdminNative);
}

function decodeVapidKey(key: string): ArrayBuffer {
  const base64 = key.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
  const buffer = new ArrayBuffer(raw.length);
  const bytes = new Uint8Array(buffer);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return buffer;
}

function keysMatch(existing: ArrayBuffer | null | undefined, expected: ArrayBuffer): boolean {
  if (!existing || existing.byteLength !== expected.byteLength) return false;
  const a = new Uint8Array(existing);
  const b = new Uint8Array(expected);
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function isWebPushSupported(): boolean {
  if (isNativeAdminShell()) {
    return typeof window !== 'undefined' && 'Notification' in window;
  }
  return typeof window !== 'undefined'
    && window.isSecureContext
    && 'serviceWorker' in navigator
    && 'PushManager' in window
    && 'Notification' in window;
}

export async function hasActiveWebPushSubscription(): Promise<boolean> {
  if (isNativeAdminShell()) {
    return typeof window !== 'undefined'
      && 'Notification' in window
      && Notification.permission === 'granted'
      && typeof (window as Window & { __clickitAdminExpoPushToken?: string }).__clickitAdminExpoPushToken === 'string';
  }
  if (!isWebPushSupported() || Notification.permission !== 'granted') return false;
  const registration = await navigator.serviceWorker.getRegistration('/');
  const subscription = await registration?.pushManager.getSubscription();
  return Boolean(subscription);
}

export function createWebPushClient(apiFetch: WebPushFetch) {
  return async function enableWebPushForCurrentDevice(): Promise<boolean> {
    if (!isWebPushSupported()) return false;

    if (isNativeAdminShell()) {
      const permission = Notification.permission === 'granted'
        ? 'granted'
        : Notification.permission === 'denied'
          ? 'denied'
          : await Notification.requestPermission();
      return permission === 'granted';
    }

    const permission = Notification.permission === 'granted'
      ? 'granted'
      : Notification.permission === 'denied'
        ? 'denied'
        : await Notification.requestPermission();
    if (permission !== 'granted') return false;

    const keyResponse = await apiFetch('/notifications/web-push-public-key');
    const keyData = (await keyResponse.json().catch(() => ({}))) as { publicKey?: string; error?: string };
    if (!keyResponse.ok || !keyData.publicKey) {
      throw new Error(keyData.error || 'Background notifications are unavailable.');
    }

    const expectedKey = decodeVapidKey(keyData.publicKey);
    const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    await navigator.serviceWorker.ready;

    let subscription = await registration.pushManager.getSubscription();
    if (subscription && !keysMatch(subscription.options?.applicationServerKey, expectedKey)) {
      await subscription.unsubscribe().catch(() => false);
      subscription = null;
    }

    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: expectedKey,
      });
    }

    const response = await apiFetch('/notifications/web-push-subscription', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(subscription),
    });
    if (!response.ok) {
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error || 'Could not save this device notification subscription.');
    }

    return true;
  };
}

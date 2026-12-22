import { apiFetch } from './apiFetch';

function decodeVapidKey(key: string): ArrayBuffer {
  const base64 = key.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
  const buffer = new ArrayBuffer(raw.length);
  const bytes = new Uint8Array(buffer);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return buffer;
}

export function isWebPushSupported(): boolean {
  return window.isSecureContext
    && 'serviceWorker' in navigator
    && 'PushManager' in window
    && 'Notification' in window;
}

export async function enableWebPushForCurrentDevice(): Promise<boolean> {
  if (!isWebPushSupported()) return false;

  const permission = Notification.permission === 'granted'
    ? 'granted'
    : Notification.permission === 'denied'
      ? 'denied'
      : await Notification.requestPermission();
  if (permission !== 'granted') return false;

  const keyResponse = await apiFetch('/notifications/web-push-public-key');
  const keyData = await keyResponse.json();
  if (!keyResponse.ok) throw new Error(keyData.error || 'Background notifications are unavailable.');

  const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription()
    || await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeVapidKey(keyData.publicKey),
    });

  const response = await apiFetch('/notifications/web-push-subscription', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(subscription),
  });
  if (!response.ok) {
    const data = await response.json();
    throw new Error(data.error || 'Could not save this device notification subscription.');
  }

  return true;
}

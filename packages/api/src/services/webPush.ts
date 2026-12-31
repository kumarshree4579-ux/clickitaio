import { StoreSettings } from '../models/storeSettings';
import { User } from '../models/user';
import { DeviceToken } from '../models/deviceToken';
import { WebPushSubscription } from '../models/webPushSubscription';

type WebPushModule = {
  setVapidDetails(subject: string, publicKey: string, privateKey: string): void;
  sendNotification(subscription: { endpoint: string; keys: { p256dh: string; auth: string } }, payload: string): Promise<unknown>;
};

export interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  sound?: 'default' | null;
  priority?: 'default' | 'normal' | 'high';
  channelId?: string;
  data?: Record<string, string>;
}

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_CHUNK_SIZE = 100;

export function isExpoPushToken(token: unknown): token is string {
  return typeof token === 'string' && /^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/.test(token.trim());
}

export async function sendExpoPushMessages(messages: ExpoPushMessage[]): Promise<{ sent: number; failed: number }> {
  let sent = 0;
  let failed = 0;

  for (let i = 0; i < messages.length; i += EXPO_CHUNK_SIZE) {
    const chunk = messages.slice(i, i + EXPO_CHUNK_SIZE);
    try {
      const res = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(chunk),
      });
      if (!res.ok) {
        failed += chunk.length;
        console.error('Expo push HTTP error:', res.status, res.statusText);
        continue;
      }
      const data = await res.json() as { data?: Array<{ status?: string; message?: string; details?: unknown }> };
      const tickets = Array.isArray(data.data) ? data.data : [];
      if (!tickets.length) {
        failed += chunk.length;
        continue;
      }
      for (const ticket of tickets) {
        if (ticket.status === 'ok') {
          sent += 1;
        } else {
          failed += 1;
          console.error('Expo push ticket error:', { message: ticket.message, details: ticket.details });
        }
      }
    } catch (error) {
      failed += chunk.length;
      console.error('Failed to send Expo push chunk:', error);
    }
  }

  return { sent, failed };
}

let webPushPromise: Promise<WebPushModule> | null = null;
let vapidConfiguredForKey: string | null = null;

function cleanEnvValue(value: string | undefined): string {
  const trimmed = (value || '').trim();
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function normalizeVapidSubject(rawSubject: string, fallbackEmail: string): string {
  const candidate = rawSubject || fallbackEmail || 'notifications@clickitltd.in';
  if (/^(mailto:|https?:\/\/)/i.test(candidate)) return candidate;
  if (candidate.includes('@')) return `mailto:${candidate}`;
  return `https://${candidate}`;
}

async function loadWebPush(): Promise<WebPushModule> {
  if (!webPushPromise) {
    // Keep static require.resolve so Vercel NFT bundles the `web-push` ESM package and deps.
    try {
      require.resolve('web-push');
    } catch {
      // Ignore pre-resolution failures; dynamic import/require below will report any load error.
    }

    webPushPromise = (Function('specifier', 'return import(specifier)')('web-push') as Promise<unknown>)
      .catch(() => require('web-push') as unknown)
      .then(module => {
        const loaded = module as WebPushModule & { default?: WebPushModule };
        const resolved = loaded.default || loaded;
        if (!resolved || typeof resolved.setVapidDetails !== 'function' || typeof resolved.sendNotification !== 'function') {
          throw new Error('web-push module loaded without setVapidDetails/sendNotification');
        }
        return resolved;
      });
  }
  return webPushPromise;
}

export async function getWebPushPublicKey(): Promise<string> {
  const publicKey = cleanEnvValue(process.env.WEB_PUSH_VAPID_PUBLIC_KEY);
  const privateKey = cleanEnvValue(process.env.WEB_PUSH_VAPID_PRIVATE_KEY);
  const missing: string[] = [];
  if (!publicKey) missing.push('WEB_PUSH_VAPID_PUBLIC_KEY');
  if (!privateKey) missing.push('WEB_PUSH_VAPID_PRIVATE_KEY');
  if (missing.length) {
    throw new Error(`Missing required environment variable(s): ${missing.join(', ')}`);
  }

  const subject = normalizeVapidSubject(
    cleanEnvValue(process.env.WEB_PUSH_SUBJECT),
    cleanEnvValue(process.env.FROM_EMAIL),
  );
  const webpush = await loadWebPush();
  const cacheKey = `${subject}|${publicKey}|${privateKey}`;
  if (vapidConfiguredForKey !== cacheKey) {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    vapidConfiguredForKey = cacheKey;
  }
  return publicKey;
}

function getStatusCode(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('statusCode' in error)) return undefined;
  return typeof error.statusCode === 'number' ? error.statusCode : undefined;
}

export async function sendNewOrderPush(order: { _id: unknown; orderNumber: string; total: number }): Promise<void> {
  const adminUsers = await User.find({
    role: { $in: ['super_admin', 'order_manager'] },
    isActive: true,
  }).select('_id').lean();
  if (!adminUsers.length) return;

  const adminUserIds = adminUsers.map(user => user._id);
  const [subscriptions, devices] = await Promise.all([
    WebPushSubscription.find({ userId: { $in: adminUserIds } }),
    DeviceToken.find({ userId: { $in: adminUserIds }, platform: 'apk' }).select('_id token').lean(),
  ]);
  if (!subscriptions.length && !devices.length) return;

  const settings = await StoreSettings.findOne().select('orderAlertSound').lean();
  const silent = settings?.orderAlertSound === 'none';
  const messageBody = `Order #${order.orderNumber} - ₹${order.total.toLocaleString('en-IN')}`;

  if (subscriptions.length) {
    await getWebPushPublicKey();
    const webpush = await loadWebPush();
    const payload = JSON.stringify({
      title: 'New order received',
      body: messageBody,
      url: `/dashboard/orders?newOrderId=${encodeURIComponent(String(order._id))}`,
      tag: `new-order-${String(order._id)}`,
      silent,
      vibrate: silent ? [] : [600, 250, 600, 250, 600],
    });

    await Promise.all(subscriptions.map(async subscription => {
      try {
        await webpush.sendNotification({
          endpoint: subscription.endpoint,
          keys: subscription.keys,
        }, payload);
      } catch (error) {
        const statusCode = getStatusCode(error);
        if (statusCode === 404 || statusCode === 410) {
          await WebPushSubscription.deleteOne({ _id: subscription._id });
          return;
        }
        console.error(`Failed to send new-order web push to subscription ${subscription._id}:`, error);
      }
    }));
  }

  if (devices.length) {
    const messages: ExpoPushMessage[] = devices
      .filter(device => isExpoPushToken(device.token))
      .map(device => ({
        to: device.token.trim(),
        title: 'New order received',
        body: messageBody,
        sound: silent ? null : 'default',
        priority: 'high',
        channelId: 'admin-orders',
        data: { type: 'new_order', orderId: String(order._id), url: `/dashboard/orders?newOrderId=${encodeURIComponent(String(order._id))}` },
      }));

    if (messages.length) {
      await sendExpoPushMessages(messages);
    }
  }
}

export async function sendCustomerPush(customerId: string, payload: { title: string; body: string; data?: Record<string, string> }): Promise<void> {
  const [subscriptions, devices] = await Promise.all([
    WebPushSubscription.find({ userId: customerId }),
    DeviceToken.find({ userId: customerId, platform: 'apk' }).select('_id token').lean(),
  ]);
  if (!subscriptions.length && !devices.length) return;

  if (subscriptions.length) {
    await getWebPushPublicKey();
    const webpush = await loadWebPush();
    const webPayload = JSON.stringify({ title: payload.title, body: payload.body, url: '/orders', tag: `order-update-${customerId}`, ...payload.data });
    await Promise.all(subscriptions.map(async sub => {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, webPayload);
      } catch (error) {
        const statusCode = getStatusCode(error);
        if (statusCode === 404 || statusCode === 410) { await WebPushSubscription.deleteOne({ _id: sub._id }); return; }
        console.error(`Customer web push failed for ${sub._id}:`, error);
      }
    }));
  }

  if (devices.length) {
    const messages: ExpoPushMessage[] = devices
      .filter(d => isExpoPushToken(d.token))
      .map(d => ({
        to: d.token.trim(),
        title: payload.title,
        body: payload.body,
        sound: 'default',
        priority: 'high',
        channelId: 'default',
        data: payload.data || {},
      }));
    if (messages.length) {
      await sendExpoPushMessages(messages);
    }
  }
}

export async function sendMarketingWebPush(title: string, message: string, tag: string): Promise<{ sent: number; failed: number }> {
  await getWebPushPublicKey();
  const subscriptions = await WebPushSubscription.find().select('_id endpoint keys').lean();
  if (!subscriptions.length) return { sent: 0, failed: 0 };

  const webpush = await loadWebPush();
  let sent = 0;
  let failed = 0;

  await Promise.all(subscriptions.map(async subscription => {
    try {
      await webpush.sendNotification({
        endpoint: subscription.endpoint,
        keys: subscription.keys,
      }, JSON.stringify({
        title,
        body: message,
        url: '/',
        tag,
      }));
      sent += 1;
    } catch (error) {
      const statusCode = getStatusCode(error);
      if (statusCode === 404 || statusCode === 410) {
        await WebPushSubscription.deleteOne({ _id: subscription._id });
        return;
      }
      failed += 1;
      console.error(`Failed to send marketing web push to subscription ${subscription._id}:`, error);
    }
  }));

  return { sent, failed };
}

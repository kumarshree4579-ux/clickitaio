import { StoreSettings } from '../models/storeSettings';
import { User } from '../models/user';
import { DeviceToken } from '../models/deviceToken';
import { WebPushSubscription } from '../models/webPushSubscription';

type WebPushModule = {
  setVapidDetails(subject: string, publicKey: string, privateKey: string): void;
  sendNotification(subscription: { endpoint: string; keys: { p256dh: string; auth: string } }, payload: string): Promise<unknown>;
};

type ExpoModule = {
  Expo: new () => {
    chunkPushNotifications(messages: unknown[]): unknown[][];
    sendPushNotificationsAsync(chunk: unknown[]): Promise<Array<{ status: string; message?: string; details?: unknown }>>;
  };
  isExpoPushToken(token: string): boolean;
};

let expoPromise: Promise<ExpoModule> | null = null;

async function loadExpo(): Promise<ExpoModule> {
  if (!expoPromise) {
    expoPromise = (Function('specifier', 'return import(specifier)')('expo-server-sdk') as Promise<unknown>)
      .then(module => {
        const loaded = module as ExpoModule & { default?: ExpoModule };
        return loaded.default || loaded;
      });
  }
  return expoPromise;
}

let webPushPromise: Promise<WebPushModule> | null = null;

async function loadWebPush(): Promise<WebPushModule> {
  if (!webPushPromise) {
    webPushPromise = (Function('specifier', 'return import(specifier)')('web-push') as Promise<unknown>)
      .then(module => {
        const loaded = module as WebPushModule & { default?: WebPushModule };
        return loaded.default || loaded;
      });
  }
  return webPushPromise;
}

export async function getWebPushPublicKey(): Promise<string> {
  const publicKey = process.env.WEB_PUSH_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.WEB_PUSH_VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.WEB_PUSH_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) {
    throw new Error('WEB_PUSH_VAPID_PUBLIC_KEY, WEB_PUSH_VAPID_PRIVATE_KEY, and WEB_PUSH_SUBJECT must be configured.');
  }
  const webpush = await loadWebPush();
  webpush.setVapidDetails(subject, publicKey, privateKey);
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
    const expoSdk = await loadExpo();
    const expo = new expoSdk.Expo();
    const messages = devices
      .filter(device => expoSdk.isExpoPushToken(device.token))
      .map(device => ({
        to: device.token,
        title: 'New order received',
        body: messageBody,
        sound: silent ? null : 'default' as const,
        priority: 'high' as const,
        channelId: 'admin-orders',
        data: { type: 'new_order', orderId: String(order._id), url: `/dashboard/orders?newOrderId=${encodeURIComponent(String(order._id))}` },
      }));

    for (const chunk of expo.chunkPushNotifications(messages)) {
      try {
        const tickets = await expo.sendPushNotificationsAsync(chunk);
        tickets.forEach(ticket => {
          if (ticket.status === 'error') {
            console.error('Failed to send new-order APK push:', {
              message: ticket.message,
              details: ticket.details,
            });
          }
        });
      } catch (error) {
        console.error('Failed to send new-order APK push chunk:', error);
      }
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
    const expoSdk = await loadExpo();
    const expo = new expoSdk.Expo();
    const messages = devices
      .filter(d => expoSdk.isExpoPushToken(d.token))
      .map(d => ({ to: d.token, title: payload.title, body: payload.body, sound: 'default' as const, priority: 'high' as const, channelId: 'default', data: payload.data || {} }));
    for (const chunk of expo.chunkPushNotifications(messages)) {
      try { await expo.sendPushNotificationsAsync(chunk); } catch (err) { console.error('Customer APK push failed:', err); }
    }
  }
}

export async function sendMarketingWebPush(title: string, message: string, tag: string): Promise<{ sent: number; failed: number }> {
  const subscriptions = await WebPushSubscription.find().select('_id endpoint keys').lean();
  if (!subscriptions.length) return { sent: 0, failed: 0 };

  await getWebPushPublicKey();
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

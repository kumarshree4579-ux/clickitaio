import webpush from 'web-push';
import { StoreSettings } from '../models/storeSettings';
import { User } from '../models/user';
import { WebPushSubscription } from '../models/webPushSubscription';

export function getWebPushPublicKey(): string {
  const publicKey = process.env.WEB_PUSH_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.WEB_PUSH_VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.WEB_PUSH_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) {
    throw new Error('WEB_PUSH_VAPID_PUBLIC_KEY, WEB_PUSH_VAPID_PRIVATE_KEY, and WEB_PUSH_SUBJECT must be configured.');
  }
  webpush.setVapidDetails(subject, publicKey, privateKey);
  return publicKey;
}

function getStatusCode(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('statusCode' in error)) return undefined;
  return typeof error.statusCode === 'number' ? error.statusCode : undefined;
}

export async function sendNewOrderWebPush(order: { _id: unknown; orderNumber: string; total: number }): Promise<void> {
  const adminUsers = await User.find({
    role: { $in: ['super_admin', 'order_manager'] },
    isActive: true,
  }).select('_id').lean();
  if (!adminUsers.length) return;

  const subscriptions = await WebPushSubscription.find({ userId: { $in: adminUsers.map(user => user._id) } });
  if (!subscriptions.length) return;

  getWebPushPublicKey();
  const settings = await StoreSettings.findOne().select('orderAlertSound').lean();
  const silent = settings?.orderAlertSound === 'none';
  const payload = JSON.stringify({
    title: 'New order received',
    body: `Order #${order.orderNumber} - ₹${order.total.toLocaleString('en-IN')}`,
    url: '/dashboard/orders',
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
      console.error(`Failed to send new-order push to subscription ${subscription._id}:`, error);
    }
  }));
}

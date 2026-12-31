import { Router, Request, Response } from 'express';
import { DeviceToken } from '../models/deviceToken';
import { BroadcastNotification } from '../models/broadcastNotification';
import { requireAuth, requireRole, optionalAuth, AuthedRequest } from '../middleware/auth';
import { sse } from '../services/sse';
import { WebPushSubscription } from '../models/webPushSubscription';
import { getWebPushPublicKey, isExpoPushToken, sendExpoPushMessages, sendMarketingWebPush } from '../services/webPush';
import rateLimit from 'express-rate-limit';

const router = Router();

const webPushSubscriptionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Too many notification subscriptions. Try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

router.get('/web-push-public-key', async (_req: Request, res: Response) => {
  try {
    return res.json({ publicKey: await getWebPushPublicKey() });
  } catch (error) {
    console.error('Web Push is not configured:', error);
    return res.status(503).json({ error: 'Background notifications are not configured on the server.' });
  }
});

router.post('/web-push-subscription', webPushSubscriptionLimiter, optionalAuth, async (req: AuthedRequest, res: Response) => {
  const { endpoint, keys } = req.body || {};
  if (
    typeof endpoint !== 'string'
    || !endpoint.startsWith('https://')
    || typeof keys?.p256dh !== 'string'
    || typeof keys?.auth !== 'string'
  ) {
    return res.status(400).json({ error: 'A valid browser push subscription is required.' });
  }

  try {
    await WebPushSubscription.findOneAndUpdate(
      { endpoint },
      {
        $set: {
          ...(req.user ? { userId: req.user.sub } : {}),
          endpoint,
          keys: { p256dh: keys.p256dh, auth: keys.auth },
          userAgent: req.get('user-agent') || '',
        },
      },
      { upsert: true, new: true, runValidators: true },
    );
    return res.json({ success: true });
  } catch (error) {
    console.error('Failed to save browser push subscription:', error);
    return res.status(500).json({ error: 'Failed to enable background notifications.' });
  }
});

router.delete('/web-push-subscription', requireAuth, requireRole('super_admin', 'order_manager'), async (req: AuthedRequest, res: Response) => {
  const { endpoint } = req.body || {};
  if (typeof endpoint !== 'string') {
    return res.status(400).json({ error: 'A browser push endpoint is required.' });
  }

  try {
    await WebPushSubscription.deleteOne({ endpoint, userId: req.user!.sub });
    return res.json({ success: true });
  } catch (error) {
    console.error('Failed to remove browser push subscription:', error);
    return res.status(500).json({ error: 'Failed to disable background notifications.' });
  }
});

// Register a new device push token
router.post('/push-token', optionalAuth, async (req: AuthedRequest, res: Response) => {
  const { token, platform } = req.body;
  if (!token || !platform) {
    return res.status(400).json({ error: 'Token and platform are required' });
  }

  try {
    const userId = req.user?.sub;
    
    // Check if token exists
    let device = await DeviceToken.findOne({ token });
    if (device) {
      if (userId && String(device.userId) !== String(userId)) {
        device.userId = userId as any;
        await device.save();
      }
    } else {
      await DeviceToken.create({ token, platform, userId: userId || null });
    }
    
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(400).json({ error: err.message });
  }
});

// Recent broadcasts feed (reliable fallback when Vercel serverless cannot hold cross-instance SSE)
router.get('/recent', async (req: Request, res: Response) => {
  try {
    const rawSince = typeof req.query.since === 'string' ? req.query.since : '';
    const parsedSince = rawSince ? new Date(rawSince) : null;
    const defaultWindowStart = new Date(Date.now() - 5 * 60 * 1000);
    const cutoff = parsedSince && !Number.isNaN(parsedSince.getTime())
      ? parsedSince
      : defaultWindowStart;

    const notifications = await BroadcastNotification.find({ createdAt: { $gt: cutoff } })
      .sort({ createdAt: 1 })
      .limit(5)
      .select('title message tag createdAt')
      .lean();

    return res.json({
      notifications: notifications.map(n => ({
        title: n.title,
        message: n.message,
        tag: n.tag,
        at: n.createdAt,
      })),
    });
  } catch (err) {
    console.error('Failed to fetch recent notifications:', err);
    return res.status(500).json({ error: 'Failed to load recent notifications.' });
  }
});

// Broadcast native push notification to all devices
router.post('/broadcast', requireAuth, requireRole('super_admin', 'order_manager'), async (req: AuthedRequest, res: Response) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!title || !message) {
    return res.status(400).json({ error: 'Title and message are required' });
  }

  try {
    const tag = `marketing-${Date.now()}-${Math.random().toString(36).slice(2)}`;

    // 1. Persist broadcast so active web visitors receive it reliably even on serverless deployments
    await BroadcastNotification.create({ title: title.slice(0, 150), message: message.slice(0, 1000), tag });

    // 2. Broadcast via SSE (for same-instance connected clients)
    sse.broadcastToAll('marketing', { title, message, tag, at: new Date() });

    // 3. Broadcast via Expo Push API (for APK installations)
    const devices = await DeviceToken.find();
    const validTokens = devices
      .map(d => d.token)
      .filter(isExpoPushToken);

    const expoResult = await sendExpoPushMessages(
      validTokens.map(to => ({
        to: to.trim(),
        sound: 'default',
        title,
        body: message,
        data: { url: '/' },
      })),
    );

    let webPushResult: { sent: number; failed: number; error?: string } = { sent: 0, failed: 0 };
    try {
      webPushResult = await sendMarketingWebPush(title, message, tag);
    } catch (error) {
      console.error('Failed to send marketing web push:', error);
      const rawMessage = error instanceof Error ? error.message : '';
      const safeDetail = rawMessage.includes('WEB_PUSH_') || rawMessage.toLowerCase().includes('vapid') || rawMessage.toLowerCase().includes('web-push')
        ? rawMessage
        : 'Check the server Web Push configuration.';
      webPushResult.error = `Background web push failed. ${safeDetail}`;
    }

    return res.json({
      success: true,
      message: `Broadcast saved for active web sessions, ${webPushResult.sent} web push subscriptions (${webPushResult.failed} failed), and ${expoResult.sent} Expo push notifications (${expoResult.failed} failed).${webPushResult.error ? ` ${webPushResult.error}` : ''}`,
      webPush: webPushResult,
      expo: expoResult,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;


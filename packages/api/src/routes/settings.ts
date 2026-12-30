import { Router, Request, Response } from 'express';
import { StoreSettings } from '../models/storeSettings';
import { requireAuth, requireRole } from '../middleware/auth';

const router = Router();

// Point-in-polygon using ray casting
function pointInPolygon(lat: number, lng: number, coords: [number, number][]): boolean {
  // coords are [lng, lat]
  let inside = false;
  for (let i = 0, j = coords.length - 1; i < coords.length; j = i++) {
    const xi = coords[i][0], yi = coords[i][1]; // lng, lat
    const xj = coords[j][0], yj = coords[j][1];
    const intersect = ((yi > lat) !== (yj > lat)) &&
      (lng < (xj - xi) * (lat - yi) / (yj - yi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function formatETA(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h} hr ${m} min` : `${h} hr`;
}

// Haversine distance in km
function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function getSettings() {
  let s = await StoreSettings.findOne();
  if (!s) s = await StoreSettings.create({});
  return s;
}

// Public: get public-facing settings (no secrets)
router.get('/public', async (_req: Request, res: Response) => {
  const s = await getSettings();
  return res.json({
    backgroundImage: s.backgroundImage,
    storeLocation: s.storeLocation,
    estimatedDeliveryMinutes: s.estimatedDeliveryMinutes,
    isDeliveryEnabled: s.isDeliveryEnabled,
    isOnlinePaymentEnabled: s.isOnlinePaymentEnabled,
    maintenanceMode: s.maintenanceMode,
    maintenanceMessage: s.maintenanceMessage,
    minOrderAmount: s.minOrderAmount,
    freeDeliveryAbove: s.freeDeliveryAbove,
    deliveryCharge: s.deliveryCharge,
    hasZones: s.deliveryZones.filter(z => z.isActive).length > 0,
    topbarTabs: s.topbarTabs,
    appTheme: s.appTheme,
    orderAlertSound: (s as any).orderAlertSound || 'beep',
    orderAlertDuration: (s as any).orderAlertDuration || 30,
    distanceDeliveryPricing: s.distanceDeliveryPricing,
  });
});

// Public: check if a lat/lng is serviceable
router.post('/check-delivery', async (req: Request, res: Response) => {
  const { lat, lng } = req.body;
  if (lat == null || lng == null) return res.status(400).json({ error: 'lat and lng required' });

  const s = await getSettings();

  if (!s.isDeliveryEnabled) {
    return res.json({ serviceable: false, message: 'Delivery is currently unavailable.' });
  }

  const activeZones = s.deliveryZones.filter(z => z.isActive && z.coordinates.length >= 3);

  // If no zones defined — treat entire area as serviceable
  if (!activeZones.length) {
    const eta = formatETA(s.estimatedDeliveryMinutes);
    const message = s.deliveryMessage.replace('{time}', eta);
    return res.json({ serviceable: true, estimatedMinutes: s.estimatedDeliveryMinutes, eta, message });
  }

  const inZone = activeZones.some(z => pointInPolygon(Number(lat), Number(lng), z.coordinates));

  if (!inZone) {
    return res.json({ serviceable: false, message: s.unserviceableMessage });
  }

  const eta = formatETA(s.estimatedDeliveryMinutes);
  const message = s.deliveryMessage.replace('{time}', eta);
  return res.json({ serviceable: true, estimatedMinutes: s.estimatedDeliveryMinutes, eta, message });
});

// Public: calculate delivery fee for a given customer location + order amount
router.post('/calculate-delivery-fee', async (req: Request, res: Response) => {
  const { lat, lng, orderAmount } = req.body;
  if (lat == null || lng == null || orderAmount == null) {
    return res.status(400).json({ error: 'lat, lng and orderAmount required' });
  }
  const s = await getSettings();
  const ddp = s.distanceDeliveryPricing;
  const amount = Number(orderAmount);

  // If distance pricing disabled — fall back to flat rules
  if (!ddp?.enabled) {
    const fee = amount >= (s.freeDeliveryAbove || 0) ? 0 : (s.deliveryCharge || 0);
    return res.json({ fee, distanceKm: null, method: 'flat' });
  }

  // Free delivery above threshold
  if (amount >= ddp.freeAboveOrderAmount) {
    return res.json({ fee: 0, distanceKm: null, method: 'free' });
  }

  // Flat fee above threshold (but below free threshold)
  if (amount >= ddp.flatFeeAboveOrderAmount) {
    return res.json({ fee: ddp.flatFee, distanceKm: null, method: 'flat' });
  }

  // Distance-based pricing for orders below applyBelowOrderAmount
  const distanceKm = haversineKm(
    s.storeLocation.lat, s.storeLocation.lng,
    Number(lat), Number(lng)
  );
  const rawFee = Math.round(distanceKm * ddp.ratePerKm);
  const fee = Math.min(Math.max(rawFee, ddp.minFee), ddp.maxFee);
  return res.json({ fee, distanceKm: Math.round(distanceKm * 10) / 10, method: 'distance' });
});

// Admin: get full settings
router.get('/', requireAuth, requireRole('super_admin'), async (_req, res: Response) => {
  return res.json(await getSettings());
});

// Admin: update settings
router.put('/', requireAuth, requireRole('super_admin'), async (req: Request, res: Response) => {
  const ALLOWED = [
    'storeName', 'storeEmail', 'storePhone', 'storeAddress', 'storeLocation',
    'backgroundImage', 'logoUrl', 'currency', 'currencySymbol',
    'estimatedDeliveryMinutes', 'isDeliveryEnabled', 'isOnlinePaymentEnabled',
    'maintenanceMode', 'maintenanceMessage', 'minOrderAmount',
    'freeDeliveryAbove', 'deliveryCharge', 'deliveryMessage', 'unserviceableMessage',
    'deliveryZones', 'topbarTabs', 'appTheme', 'orderAlertSound', 'orderAlertDuration', 'savedThemes',
    'distanceDeliveryPricing',
  ];
  const safe = Object.fromEntries(Object.entries(req.body).filter(([k]) => ALLOWED.includes(k)));
  let s = await StoreSettings.findOne();
  if (!s) s = await StoreSettings.create(safe);
  else s.set(safe);
  await s.save();
  return res.json(s);
});

export default router;

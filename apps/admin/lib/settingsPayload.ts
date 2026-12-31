export interface DeliveryZoneData {
  _id?: string;
  name: string;
  coordinates: [number, number][];
  isActive: boolean;
}

export interface TopbarTabData {
  _id?: string;
  label: string;
  categorySlug?: string;
  categorySlugs?: string[];
  isActive: boolean;
}

export interface AppThemeData {
  primaryColor: string;
  secondaryColor: string;
  activeThemeName: string;
}

export interface SavedThemeData {
  _id?: string;
  name: string;
  primaryColor: string;
  secondaryColor: string;
  backgroundImage: string;
}

export interface DistanceDeliveryPricingData {
  enabled: boolean;
  ratePerKm: number;
  minFee: number;
  maxFee: number;
  applyBelowOrderAmount: number;
  flatFeeAboveOrderAmount?: number;
  flatFee: number;
  freeAboveOrderAmount: number;
}

export interface StoreSettingsData {
  _id?: string;
  __v?: number;
  createdAt?: string;
  updatedAt?: string;
  storeLocation: { lat: number; lng: number };
  backgroundImage?: string;
  estimatedDeliveryMinutes: number;
  deliveryMessage: string;
  unserviceableMessage: string;
  isDeliveryEnabled: boolean;
  isOnlinePaymentEnabled: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  minOrderAmount: number;
  freeDeliveryAbove: number;
  deliveryCharge: number;
  deliveryZones: DeliveryZoneData[];
  topbarTabs: TopbarTabData[];
  appTheme?: AppThemeData;
  orderAlertSound?: 'beep' | 'chime' | 'bell' | 'urgent' | 'none';
  orderAlertDuration?: number;
  savedThemes: SavedThemeData[];
  distanceDeliveryPricing?: DistanceDeliveryPricingData;
}

function finiteOr(value: unknown, fallback: number): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function normalizeHexColor(value: unknown, fallback: string): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed;
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return fallback;
}

function clampLatitude(value: unknown, fallback: number): number {
  const num = finiteOr(value, fallback);
  return Math.max(-90, Math.min(90, num));
}

function clampLongitude(value: unknown, fallback: number): number {
  const num = finiteOr(value, fallback);
  return Math.max(-180, Math.min(180, num));
}

const VALID_ALERT_SOUNDS = new Set(['beep', 'chime', 'bell', 'urgent', 'none']);

export function sanitizeSettingsForSave(raw: StoreSettingsData): Omit<StoreSettingsData, '_id' | '__v' | 'createdAt' | 'updatedAt'> {
  const sound = raw.orderAlertSound && VALID_ALERT_SOUNDS.has(raw.orderAlertSound) ? raw.orderAlertSound : 'beep';
  const payload: Omit<StoreSettingsData, '_id' | '__v' | 'createdAt' | 'updatedAt'> = {
    storeLocation: {
      lat: clampLatitude(raw.storeLocation?.lat, 20.5937),
      lng: clampLongitude(raw.storeLocation?.lng, 78.9629),
    },
    backgroundImage: (raw.backgroundImage ?? '').trim(),
    estimatedDeliveryMinutes: Math.max(1, Math.min(1440, Math.round(finiteOr(raw.estimatedDeliveryMinutes, 45)))),
    deliveryMessage: (raw.deliveryMessage ?? '').trim().slice(0, 300),
    unserviceableMessage: (raw.unserviceableMessage ?? '').trim().slice(0, 300),
    isDeliveryEnabled: Boolean(raw.isDeliveryEnabled),
    isOnlinePaymentEnabled: raw.isOnlinePaymentEnabled !== false,
    maintenanceMode: Boolean(raw.maintenanceMode),
    maintenanceMessage: (raw.maintenanceMessage ?? '').trim().slice(0, 500),
    minOrderAmount: Math.max(0, finiteOr(raw.minOrderAmount, 0)),
    freeDeliveryAbove: Math.max(0, finiteOr(raw.freeDeliveryAbove, 0)),
    deliveryCharge: Math.max(0, finiteOr(raw.deliveryCharge, 0)),
    deliveryZones: (raw.deliveryZones || [])
      .filter(z => Array.isArray(z.coordinates) && z.name?.trim())
      .map(z => ({
        name: z.name.trim().slice(0, 100),
        coordinates: z.coordinates
          .filter(point => Array.isArray(point) && point.length >= 2 && Number.isFinite(Number(point[0])) && Number.isFinite(Number(point[1])))
          .map((point): [number, number] => [clampLongitude(point[0], 0), clampLatitude(point[1], 0)]),
        isActive: Boolean(z.isActive),
      }))
      .filter(z => z.coordinates.length >= 3),
    topbarTabs: (raw.topbarTabs || [])
      .filter(t => t.label?.trim())
      .map(t => ({
        label: t.label.trim().slice(0, 50),
        ...(typeof t.categorySlug === 'string' && t.categorySlug.trim() ? { categorySlug: t.categorySlug.trim() } : {}),
        categorySlugs: Array.isArray(t.categorySlugs)
          ? t.categorySlugs.filter((slug): slug is string => typeof slug === 'string' && slug.trim().length > 0)
          : [],
        isActive: t.isActive !== false,
      })),
    orderAlertSound: sound,
    orderAlertDuration: Math.max(3, Math.min(30, Math.round(finiteOr(raw.orderAlertDuration, 30)))),
    savedThemes: (raw.savedThemes || [])
      .filter(t => t.name?.trim())
      .map(t => ({
        name: t.name.trim().slice(0, 50),
        primaryColor: normalizeHexColor(t.primaryColor, '#05b966'),
        secondaryColor: normalizeHexColor(t.secondaryColor, '#0d8c51'),
        backgroundImage: (t.backgroundImage || '').trim(),
      })),
  };

  if (raw.appTheme) {
    payload.appTheme = {
      primaryColor: normalizeHexColor(raw.appTheme.primaryColor, '#05b966'),
      secondaryColor: normalizeHexColor(raw.appTheme.secondaryColor, '#0d8c51'),
      activeThemeName: raw.appTheme.activeThemeName?.trim().slice(0, 50) || 'default',
    };
  }

  if (raw.distanceDeliveryPricing) {
    const threshold = Math.max(
      0,
      finiteOr(
        raw.distanceDeliveryPricing.applyBelowOrderAmount ?? raw.distanceDeliveryPricing.flatFeeAboveOrderAmount,
        500,
      ),
    );
    payload.distanceDeliveryPricing = {
      enabled: Boolean(raw.distanceDeliveryPricing.enabled),
      ratePerKm: Math.max(0, finiteOr(raw.distanceDeliveryPricing.ratePerKm, 0)),
      minFee: Math.max(0, finiteOr(raw.distanceDeliveryPricing.minFee, 0)),
      maxFee: Math.max(0, finiteOr(raw.distanceDeliveryPricing.maxFee, 0)),
      applyBelowOrderAmount: threshold,
      flatFeeAboveOrderAmount: threshold,
      flatFee: Math.max(0, finiteOr(raw.distanceDeliveryPricing.flatFee, 0)),
      freeAboveOrderAmount: Math.max(0, finiteOr(raw.distanceDeliveryPricing.freeAboveOrderAmount, 0)),
    };
  }

  return payload;
}

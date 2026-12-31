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

export function sanitizeSettingsForSave(raw: StoreSettingsData): Omit<StoreSettingsData, '_id' | '__v' | 'createdAt' | 'updatedAt'> {
  const payload: Omit<StoreSettingsData, '_id' | '__v' | 'createdAt' | 'updatedAt'> = {
    storeLocation: {
      lat: Number(raw.storeLocation?.lat ?? 20.5937),
      lng: Number(raw.storeLocation?.lng ?? 78.9629),
    },
    backgroundImage: raw.backgroundImage || '',
    estimatedDeliveryMinutes: Math.max(1, Math.min(1440, Math.round(Number(raw.estimatedDeliveryMinutes) || 45))),
    deliveryMessage: (raw.deliveryMessage ?? '').trim(),
    unserviceableMessage: (raw.unserviceableMessage ?? '').trim(),
    isDeliveryEnabled: Boolean(raw.isDeliveryEnabled),
    isOnlinePaymentEnabled: raw.isOnlinePaymentEnabled !== false,
    maintenanceMode: Boolean(raw.maintenanceMode),
    maintenanceMessage: (raw.maintenanceMessage ?? '').trim(),
    minOrderAmount: Math.max(0, Number(raw.minOrderAmount) || 0),
    freeDeliveryAbove: Math.max(0, Number(raw.freeDeliveryAbove) || 0),
    deliveryCharge: Math.max(0, Number(raw.deliveryCharge) || 0),
    deliveryZones: (raw.deliveryZones || [])
      .filter(z => Array.isArray(z.coordinates) && z.coordinates.length >= 3 && z.name?.trim())
      .map(z => ({
        name: z.name.trim(),
        coordinates: z.coordinates,
        isActive: Boolean(z.isActive),
      })),
    topbarTabs: (raw.topbarTabs || [])
      .filter(t => t.label?.trim())
      .map(t => ({
        label: t.label.trim(),
        ...(t.categorySlug ? { categorySlug: t.categorySlug } : {}),
        categorySlugs: Array.isArray(t.categorySlugs) ? t.categorySlugs : [],
        isActive: t.isActive !== false,
      })),
    orderAlertSound: raw.orderAlertSound || 'beep',
    orderAlertDuration: Math.max(3, Math.min(30, Math.round(Number(raw.orderAlertDuration) || 30))),
    savedThemes: (raw.savedThemes || [])
      .filter(t => t.name?.trim())
      .map(t => ({
        name: t.name.trim(),
        primaryColor: t.primaryColor,
        secondaryColor: t.secondaryColor,
        backgroundImage: t.backgroundImage || '',
      })),
  };

  if (raw.appTheme) {
    payload.appTheme = {
      primaryColor: raw.appTheme.primaryColor || '#05b966',
      secondaryColor: raw.appTheme.secondaryColor || '#0d8c51',
      activeThemeName: raw.appTheme.activeThemeName?.trim() || 'default',
    };
  }

  if (raw.distanceDeliveryPricing) {
    const threshold = Math.max(
      0,
      Number(
        raw.distanceDeliveryPricing.applyBelowOrderAmount ??
          raw.distanceDeliveryPricing.flatFeeAboveOrderAmount ??
          500,
      ) || 0,
    );
    payload.distanceDeliveryPricing = {
      enabled: Boolean(raw.distanceDeliveryPricing.enabled),
      ratePerKm: Math.max(0, Number(raw.distanceDeliveryPricing.ratePerKm) || 0),
      minFee: Math.max(0, Number(raw.distanceDeliveryPricing.minFee) || 0),
      maxFee: Math.max(0, Number(raw.distanceDeliveryPricing.maxFee) || 0),
      applyBelowOrderAmount: threshold,
      flatFeeAboveOrderAmount: threshold,
      flatFee: Math.max(0, Number(raw.distanceDeliveryPricing.flatFee) || 0),
      freeAboveOrderAmount: Math.max(0, Number(raw.distanceDeliveryPricing.freeAboveOrderAmount) || 0),
    };
  }

  return payload;
}

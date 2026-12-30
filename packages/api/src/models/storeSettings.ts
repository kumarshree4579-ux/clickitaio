import { Schema, model, Document } from 'mongoose';

export interface IDeliveryZone {
  name: string;
  coordinates: [number, number][]; // [lng, lat] pairs forming a polygon
  isActive: boolean;
}

export interface IDistanceDeliveryPricing {
  enabled: boolean;
  ratePerKm: number;
  minFee: number;
  maxFee: number;
  applyBelowOrderAmount: number; // use distance pricing only when order < this
  flatFeeAboveOrderAmount: number; // above this order amount, use flatFee instead
  flatFee: number; // flat fee when order >= flatFeeAboveOrderAmount
  freeAboveOrderAmount: number; // free delivery when order >= this
}

export interface IStoreSettings extends Document {
  storeName: string;
  storeEmail: string;
  storePhone: string;
  storeAddress: string;
  logoUrl: string;
  currency: string;
  currencySymbol: string;
  backgroundImage: string;
  storeLocation: { lat: number; lng: number };
  deliveryZones: IDeliveryZone[];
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
  topbarTabs?: { label: string; categorySlug?: string; categorySlugs?: string[]; isActive: boolean }[];
  appTheme?: { primaryColor: string; secondaryColor: string; activeThemeName: string };
  savedThemes: { name: string; primaryColor: string; secondaryColor: string; backgroundImage: string }[];
  orderAlertSound?: 'beep' | 'chime' | 'bell' | 'urgent' | 'none';
  orderAlertDuration?: number;
  distanceDeliveryPricing?: IDistanceDeliveryPricing;
}

const StoreSettingsSchema = new Schema<IStoreSettings>({
  storeName: { type: String, default: 'Clickit' },
  storeEmail: { type: String, default: '' },
  storePhone: { type: String, default: '' },
  storeAddress: { type: String, default: '' },
  logoUrl: { type: String, default: '' },
  currency: { type: String, default: 'INR' },
  currencySymbol: { type: String, default: '₹' },
  backgroundImage: { type: String, default: '' },
  storeLocation: {
    lat: { type: Number, default: 20.5937 },
    lng: { type: Number, default: 78.9629 },
  },
  deliveryZones: [{
    name: { type: String, required: true },
    coordinates: { type: Array, default: [] }, // array of [lng, lat]
    isActive: { type: Boolean, default: true },
  }],
  estimatedDeliveryMinutes: { type: Number, default: 45 },
  deliveryMessage: { type: String, default: 'Delivery in {time}' },
  unserviceableMessage: { type: String, default: 'Sorry, we do not deliver to your area yet.' },
  isDeliveryEnabled: { type: Boolean, default: true },
  isOnlinePaymentEnabled: { type: Boolean, default: true },
  maintenanceMode: { type: Boolean, default: false },
  maintenanceMessage: { type: String, default: 'We are temporarily unavailable while we make improvements. Please check back soon.' },
  minOrderAmount: { type: Number, default: 0 },
  freeDeliveryAbove: { type: Number, default: 500 },
  deliveryCharge: { type: Number, default: 49 },
  topbarTabs: [{
    label: String,
    categorySlug: String,
    categorySlugs: { type: [String], default: undefined },
    isActive: { type: Boolean, default: true },
  }],
  appTheme: {
    primaryColor: { type: String, default: '#05b966' },
    secondaryColor: { type: String, default: '#0d8c51' },
    activeThemeName: { type: String, default: 'default' },
  },
  savedThemes: [{
    name: String,
    primaryColor: String,
    secondaryColor: String,
    backgroundImage: String,
  }],
  orderAlertSound: { type: String, enum: ['beep', 'chime', 'bell', 'urgent', 'none'], default: 'beep' },
  orderAlertDuration: { type: Number, default: 30 },
  distanceDeliveryPricing: {
    enabled: { type: Boolean, default: false },
    ratePerKm: { type: Number, default: 10 },
    minFee: { type: Number, default: 20 },
    maxFee: { type: Number, default: 100 },
    applyBelowOrderAmount: { type: Number, default: 500 },
    flatFeeAboveOrderAmount: { type: Number, default: 500 },
    flatFee: { type: Number, default: 0 },
    freeAboveOrderAmount: { type: Number, default: 1000 },
  },
}, { timestamps: true });

export const StoreSettings = model<IStoreSettings>('StoreSettings', StoreSettingsSchema);

import { Schema, model, Document } from 'mongoose';

export interface IDeliveryZone {
  name: string;
  coordinates: [number, number][]; // [lng, lat] pairs forming a polygon
  isActive: boolean;
}

export interface IStoreSettings extends Document {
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
  orderAlertDuration?: number; // seconds
}

const StoreSettingsSchema = new Schema<IStoreSettings>({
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
}, { timestamps: true });

export const StoreSettings = model<IStoreSettings>('StoreSettings', StoreSettingsSchema);

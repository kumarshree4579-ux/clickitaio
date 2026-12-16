import { Document, Schema, Types, model } from 'mongoose';

export interface IWebPushSubscription extends Document {
  userId: Types.ObjectId;
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  userAgent?: string;
}

const WebPushSubscriptionSchema = new Schema<IWebPushSubscription>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  endpoint: { type: String, required: true, unique: true },
  keys: {
    p256dh: { type: String, required: true },
    auth: { type: String, required: true },
  },
  userAgent: { type: String },
}, { timestamps: true });

export const WebPushSubscription = model<IWebPushSubscription>('WebPushSubscription', WebPushSubscriptionSchema);

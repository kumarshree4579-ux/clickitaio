import { Document, Schema, model } from 'mongoose';

export interface IBroadcastNotification extends Document {
  title: string;
  message: string;
  tag: string;
  createdAt: Date;
}

const BroadcastNotificationSchema = new Schema<IBroadcastNotification>({
  title: { type: String, required: true, trim: true, maxlength: 150 },
  message: { type: String, required: true, trim: true, maxlength: 1000 },
  tag: { type: String, required: true, unique: true },
  createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 7 },
});

export const BroadcastNotification = model<IBroadcastNotification>('BroadcastNotification', BroadcastNotificationSchema);

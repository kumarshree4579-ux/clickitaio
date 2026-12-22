import { Schema, model, Document } from 'mongoose';

export type UserRole = 'super_admin' | 'inventory_staff' | 'order_manager' | 'customer';
export type UserGender = 'female' | 'male' | 'non_binary' | 'prefer_not_to_say';

export interface IUser extends Document {
  name?: string;
  email?: string;
  mobile?: string;
  gender?: UserGender;
  dateOfBirth?: string;
  passwordHash?: string;
  role: UserRole;
  isActive: boolean;
  createdAt?: Date;
}

const UserSchema = new Schema<IUser>({
  name: { type: String },
  email: { type: String, sparse: true, unique: true },
  mobile: { type: String, sparse: true, unique: true },
  gender: { type: String, enum: ['female', 'male', 'non_binary', 'prefer_not_to_say'] },
  dateOfBirth: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
  passwordHash: { type: String },
  role: { type: String, enum: ['super_admin', 'inventory_staff', 'order_manager', 'customer'], default: 'customer' },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });

export const User = model<IUser>('User', UserSchema);

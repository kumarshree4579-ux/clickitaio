import { Schema, model, Document, Types } from 'mongoose';

export interface ICategoryProductOrder extends Document {
  category: Types.ObjectId;
  productIds: Types.ObjectId[];
}

const CategoryProductOrderSchema = new Schema<ICategoryProductOrder>({
  category: { type: Schema.Types.ObjectId, ref: 'Category', required: true, unique: true },
  productIds: [{ type: Schema.Types.ObjectId, ref: 'Product' }],
}, { timestamps: true });

export const CategoryProductOrder = model<ICategoryProductOrder>('CategoryProductOrder', CategoryProductOrderSchema);

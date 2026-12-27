import { Schema, model, Document, Types } from 'mongoose';
import { buildProductSearchIndex } from '../utils/productSearch';

export interface IProductVariant {
  sku: string;
  label: string;
  attributes: Record<string, string>;
  mrp: number;
  price: number;
  sellingPrice: number;
  stock: number;
  image?: string;
  barcode?: string;
}

export interface IProduct extends Document {
  name: string;
  slug: string;
  sku: string;
  barcode?: string;
  brand?: Types.ObjectId;
  category?: Types.ObjectId;
  subCategory?: Types.ObjectId;
  description?: string;
  shortDescription?: string;
  mrp: number;
  sellingPrice: number;
  costPrice?: number;
  gst?: number;
  images: { url: string; public_id?: string; alt?: string }[];
  stock: number;
  minStock?: number;
  variants: IProductVariant[];
  isFeatured: boolean;
  isNewArrival: boolean;
  isBestSeller: boolean;
  isTrending: boolean;
  status: 'active' | 'inactive' | 'draft';
  metaTitle?: string;
  metaDescription?: string;
  tags: string[];
  weight?: string;
  warranty?: string;
  returnPolicy?: string;
  pendingImages?: string[];
  searchTokens: string[];
  searchSignatures: string[];
}

const ProductSchema = new Schema<IProduct>({
  name: { type: String, required: true },
  slug: { type: String, required: true, unique: true },
  sku: { type: String, required: true, unique: true },
  barcode: { type: String },
  brand: { type: Schema.Types.ObjectId, ref: 'Brand' },
  category: { type: Schema.Types.ObjectId, ref: 'Category' },
  subCategory: { type: Schema.Types.ObjectId, ref: 'Category' },
  description: { type: String },
  shortDescription: { type: String },
  mrp: { type: Number, required: true },
  sellingPrice: { type: Number, required: true },
  costPrice: { type: Number },
  gst: { type: Number, default: 0 },
  images: [{ url: String, public_id: String, alt: String }],
  stock: { type: Number, default: 0 },
  minStock: { type: Number, default: 0 },
  variants: [{
    sku: String,
    label: String,
    attributes: { type: Map, of: String },
    mrp: { type: Number, default: 0 },
    price: Number,
    sellingPrice: { type: Number, default: 0 },
    stock: Number,
    image: String,
    barcode: String,
  }],
  isFeatured: { type: Boolean, default: false },
  isNewArrival: { type: Boolean, default: false },
  isBestSeller: { type: Boolean, default: false },
  isTrending: { type: Boolean, default: false },
  status: { type: String, enum: ['active', 'inactive', 'draft'], default: 'active' },
  metaTitle: { type: String },
  metaDescription: { type: String },
  tags: [{ type: String }],
  weight: { type: String },
  warranty: { type: String },
  returnPolicy: { type: String },
  pendingImages: [{ type: String }],
  searchTokens: { type: [String], default: [], select: false },
  searchSignatures: { type: [String], default: [], select: false },
}, { timestamps: true });

ProductSchema.index({ name: 'text', description: 'text', tags: 'text' });
ProductSchema.index({ status: 1, searchSignatures: 1 });

ProductSchema.pre('save', function () {
  this.set(buildProductSearchIndex(this));
});

ProductSchema.pre('insertMany', function (next, documents: IProduct[]) {
  documents.forEach(document => {
    Object.assign(document, buildProductSearchIndex(document));
  });
  next();
});

ProductSchema.pre('findOneAndUpdate', async function () {
  const update = this.getUpdate() as Record<string, unknown> | null;
  if (!update) return;

  const fields = (update.$set && typeof update.$set === 'object'
    ? update.$set
    : update) as Record<string, unknown>;
  if (!('name' in fields) && !('tags' in fields)) return;

  const existing = await this.model.findOne(this.getQuery()).select('name tags').lean();
  if (!existing || Array.isArray(existing)) return;

  const index = buildProductSearchIndex({
    name: typeof fields.name === 'string' ? fields.name : existing.name,
    tags: Array.isArray(fields.tags) ? fields.tags as string[] : existing.tags,
  });
  const existingSet = update.$set && typeof update.$set === 'object'
    ? update.$set as Record<string, unknown>
    : fields;
  this.setUpdate({
    ...(update.$set && typeof update.$set === 'object' ? update : { $set: fields }),
    $set: { ...existingSet, ...index },
  });
});

export const Product = model<IProduct>('Product', ProductSchema);

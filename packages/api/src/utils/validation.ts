import { z } from 'zod';
import { Request, Response, NextFunction } from 'express';

// ── Schemas ────────────────────────────────────────────

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  adminOnly: z.boolean().optional(),
});

export const OtpRequestSchema = z.object({
  email: z.string().email().optional(),
  mobile: z.string().min(10).max(15).optional(),
}).refine(data => data.email || data.mobile, {
  message: 'Either email or mobile is required',
});

export const OtpVerifySchema = z.object({
  email: z.string().email().optional(),
  mobile: z.string().min(10).max(15).optional(),
  otp: z.string().length(6),
  name: z.string().trim().min(1).max(100).optional(),
  gender: z.enum(['female', 'male', 'non_binary', 'prefer_not_to_say']).optional(),
  dateOfBirth: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine(value => {
      const date = new Date(`${value}T00:00:00.000Z`);
      return !Number.isNaN(date.getTime())
        && date.toISOString().slice(0, 10) === value
        && value <= new Date().toISOString().slice(0, 10);
    }, 'Date of birth must be a valid date in the past')
    .optional(),
}).refine(data => data.email || data.mobile, {
  message: 'Either email or mobile is required',
});

export const ProfileUpdateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  mobile: z.string().trim().transform(value => value.replace(/[\s()-]/g, '')).pipe(z.string().regex(/^\+?\d{10,15}$/)).optional(),
  gender: z.enum(['female', 'male', 'non_binary', 'prefer_not_to_say']).optional(),
  dateOfBirth: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine(value => {
      const date = new Date(`${value}T00:00:00.000Z`);
      return !Number.isNaN(date.getTime())
        && date.toISOString().slice(0, 10) === value
        && value <= new Date().toISOString().slice(0, 10);
    }, 'Date of birth must be a valid date in the past')
    .optional(),
}).refine(data => data.name !== undefined || data.mobile !== undefined || data.gender !== undefined || data.dateOfBirth !== undefined, {
  message: 'At least one profile field is required',
});

export const ProductSchema = z.object({
  name: z.string().min(2).max(200),
  sku: z.string().min(1).max(50),
  slug: z.string().min(2).max(200),
  mrp: z.number().positive(),
  sellingPrice: z.number().positive(),
  costPrice: z.number().min(0).optional(),
  stock: z.number().int().min(0).default(0),
  minStock: z.number().int().min(0).default(0),
  category: z.string().nullable().optional(),
  subCategory: z.string().nullable().optional(),
  brand: z.string().nullable().optional(),
  description: z.string().max(5000).nullable().optional(),
  shortDescription: z.string().max(500).nullable().optional(),
  status: z.enum(['active', 'inactive', 'draft']).default('active'),
  isFeatured: z.boolean().default(false),
  isNewArrival: z.boolean().default(false),
  isBestSeller: z.boolean().default(false),
  isTrending: z.boolean().default(false),
  gst: z.number().min(0).max(100).default(0),
  weight: z.string().max(100).nullable().optional(),
  warranty: z.string().max(200).nullable().optional(),
  returnPolicy: z.string().max(500).nullable().optional(),
  tags: z.array(z.string()).default([]),
  images: z.array(z.object({ url: z.string().url(), alt: z.string().optional(), public_id: z.string().optional() })).default([]),
  variants: z.array(z.object({
    sku: z.string(),
    label: z.string().default(''),
    attributes: z.record(z.string(), z.string()),
    mrp: z.number().min(0).default(0),
    price: z.number().min(0),
    sellingPrice: z.number().min(0).default(0),
    stock: z.number().int().min(0).default(0),
    image: z.string().nullable().optional(),
    barcode: z.string().nullable().optional(),
  })).default([]),
});

export const CategorySchema = z.object({
  name: z.string().min(1).max(100),
  slug: z.string().min(1).max(100),
  parent: z.string().nullable().optional(),
  description: z.string().max(500).optional(),
  image: z.string().url().optional().or(z.literal('')),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).default(0),
});

export const BrandSchema = z.object({
  name: z.string().trim().min(1).max(100),
  slug: z.string().trim().min(1).max(100),
  logo: z.string().url().optional().or(z.literal('')),
  description: z.string().max(500).optional(),
  website: z.string().url().optional().or(z.literal('')),
  isActive: z.boolean().default(true),
});

export const CmsPageSchema = z.object({
  title: z.string().trim().min(1).max(200),
  slug: z.string().trim().min(1).max(100).regex(/^[a-z0-9-]+$/, 'Slug can only contain lowercase letters, numbers, and hyphens'),
  content: z.string().min(1),
  metaTitle: z.string().max(200).optional(),
  metaDescription: z.string().max(500).optional(),
  isActive: z.boolean().default(true),
});

export const OrderSchema = z.object({
  items: z.array(z.object({
    _id: z.string(),
    qty: z.number().int().positive(),
    variantSku: z.string().optional(),
  })).min(1),
  address: z.object({
    name: z.string().min(1),
    phone: z.string().min(10).max(15),
    line1: z.string().min(1),
    line2: z.string().optional(),
    city: z.string().min(1),
    state: z.string().min(1),
    pincode: z.string().min(4).max(10),
    country: z.string().default('India'),
  }),
  paymentMethod: z.enum(['razorpay', 'cod', 'wallet']),
  couponCode: z.string().optional(),
  notes: z.string().max(500).optional(),
});

export const OrderEditSchema = z.object({
  items: z.array(z.object({
    productId: z.string().regex(/^[0-9a-f]{24}$/i).transform(value => value.toLowerCase()),
    variantSku: z.string().trim().max(100).optional(),
    qty: z.number().int().positive().max(999),
  })).min(1).max(100).refine(
    items => new Set(items.map(item => `${item.productId}::${item.variantSku || ''}`)).size === items.length,
    'An order can only contain one line per product option',
  ),
  address: z.object({
    name: z.string().trim().min(1).max(100),
    phone: z.string().trim().min(10).max(15),
    line1: z.string().trim().min(1).max(200),
    line2: z.string().trim().max(200).optional(),
    city: z.string().trim().min(1).max(100),
    state: z.string().trim().min(1).max(100),
    pincode: z.string().trim().min(4).max(10),
    country: z.string().trim().min(1).max(100),
  }),
  notes: z.string().max(500).optional(),
});

export const ReviewSchema = z.object({
  product: z.string(),
  rating: z.number().int().min(1).max(5),
  title: z.string().max(200).optional(),
  body: z.string().min(5).max(2000),
  orderId: z.string().optional(),
});

export const CouponSchema = z.object({
  code: z.string().trim().min(3).max(20).toUpperCase(),
  type: z.enum(['flat', 'percentage', 'free_shipping']),
  value: z.number().min(0),
  minOrderAmount: z.number().min(0).default(0),
  maxDiscount: z.number().positive().nullable().optional(),
  usageLimit: z.number().int().positive().nullable().optional(),
  perCustomerLimit: z.number().int().positive().default(1),
  expiresAt: z.string().refine(v => !Number.isNaN(Date.parse(v)), 'Invalid expiration date').nullable().optional(),
  isActive: z.boolean().default(true),
  description: z.string().max(200).optional(),
});

export const AddressSchema = z.object({
  name: z.string().min(1),
  phone: z.string().min(10).max(15),
  line1: z.string().min(1),
  line2: z.string().optional(),
  city: z.string().min(1),
  state: z.string().min(1),
  pincode: z.string().min(4).max(10),
  country: z.string().default('India'),
  isDefault: z.boolean().default(false),
});

// ── Middleware factory ─────────────────────────────────

export function validate(schema: z.ZodSchema) {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const details = (result as any).error.issues.map((e: any) => ({ field: e.path.join('.'), message: e.message }));
      const firstError = details[0];
      const errorMessage = firstError ? `${firstError.field}: ${firstError.message}` : 'Validation failed';
      return res.status(400).json({
        error: errorMessage,
        details: details,
      });
    }
    req.body = result.data;
    next();
  };
}

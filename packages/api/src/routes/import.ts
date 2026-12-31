/**
 * @route /import
 *
 * Excel/JSON product import pipeline for bulk and single-row ingestion.
 *
 * ## Endpoints
 *
 * ### POST /import/products  [super_admin | inventory_staff]
 * Bulk Excel import. Accepts a `.xlsx` file (max 16 MB) via `multipart/form-data`.
 *
 * ### GET /import/products/export  [super_admin | inventory_staff]
 * Exports every product using the same columns as the import template. Images
 * are returned as pipe-separated URLs so exported rows can be re-imported.
 *
 * **Column mapping** (case-insensitive, first match wins):
 * | Field          | Accepted column names                          |
 * |----------------|------------------------------------------------|
 * | SKU            | `sku`                                          |
 * | Name           | `product name`, `name`                         |
 * | MRP            | `mrp`                                          |
 * | Selling price  | `selling price`, `price`                       |
 * | Cost price     | `cost price`, `costprice`                      |
 * | GST %          | `gst`                                          |
 * | Stock          | `stock`                                        |
 * | Min stock      | `min stock`, `minstock`                        |
 * | Category       | `category`                                     |
 * | Sub-category   | `sub category`, `subcategory`                  |
 * | Brand          | `brand`                                        |
 * | Images         | `images` (pipe-separated URLs or filenames), or `image1`…`image20` |
 * | Tags           | `tags` (comma-separated)                       |
 * | Status         | `status`                                       |
 *
 * Categories and brands are auto-created if they don’t exist.
 * Image filenames are resolved against the `Media` collection; unresolved
 * filenames are returned in `missingImages` for deferred linking.
 *
 * **Response**: `{ summary: { total, created, updated, errors, skipped }, results[], missingImages[] }`
 *
 * ### POST /import/analyze  [super_admin | inventory_staff]
 * Accepts `{ skus: string[] }` and returns `{ existingSkus: string[] }`.
 * Used by the admin UI to preview which rows would be updates vs. creates
 * before committing the full import.
 *
 * ### POST /import/single  [super_admin | inventory_staff]
 * Import or update a single product from a JSON `rowData` object.
 * Accepts the same field names as the bulk handler (camelCase or spaced).
 * Pass `override: true` to update an existing SKU; without it, existing
 * products are skipped.
 *
 * ## Shared helpers (module-level)
 * - `resolveCategory(name, parentId?)` — find-or-create category by name.
 * - `resolveBrand(name)` — find-or-create brand by name.
 * - `resolveImages(imagesStr)` — split pipe-separated list, resolve Media
 *   records, return `{ resolved, pending }`.
 */

import { Router, Response } from 'express';
import multer from 'multer';
import ExcelJS from 'exceljs';
import { Product } from '../models/product';
import { Category } from '../models/category';
import { Brand } from '../models/brand';
import { Media } from '../models/media';
import { requireAuth, requireRole, AuthedRequest } from '../middleware/auth';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 16 * 1024 * 1024 } });

function toSlug(str: string) {
  return str.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '') + '-' + Date.now().toString(36);
}

function parseBool(val: string): boolean {
  return ['true', '1', 'yes', 'y'].includes(val.toLowerCase().trim());
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function resolveCategory(name: string, parentId?: string): Promise<string | undefined> {
  if (!name) return undefined;
  const key = escapeRegex(name.trim());
  let cat = await Category.findOne({ name: { $regex: new RegExp(`^${key}$`, 'i') } });
  if (!cat) cat = await Category.create({ name: name.trim(), slug: toSlug(name), ...(parentId ? { parent: parentId } : {}) });
  return cat._id.toString();
}

async function resolveBrand(name: string): Promise<string | undefined> {
  if (!name) return undefined;
  const key = escapeRegex(name.trim());
  let brand = await Brand.findOne({ name: { $regex: new RegExp(`^${key}$`, 'i') } });
  if (!brand) brand = await Brand.create({ name: name.trim(), slug: toSlug(name) });
  return brand._id.toString();
}

async function resolveImages(imagesStr: string): Promise<{ resolved: { url: string }[]; pending: string[] }> {
  if (!imagesStr) return { resolved: [], pending: [] };
  const filenames = imagesStr.split('|').map(f => f.trim()).filter(Boolean);
  const resolved: { url: string }[] = [];
  const pending: string[] = [];
  for (const filename of filenames) {
    if (filename.startsWith('http://') || filename.startsWith('https://')) {
      resolved.push({ url: filename });
    } else {
      const media = await Media.findOne({ originalName: filename });
      if (media) resolved.push({ url: media.url });
      else pending.push(filename);
    }
  }
  return { resolved, pending };
}

function preserveExistingImages(
  images: { url: string }[],
  existingImages: { url: string; public_id?: string; alt?: string }[] = []
) {
  return images.map(image => {
    const existing = existingImages.find(candidate => candidate.url === image.url);
    return existing
      ? { url: existing.url, public_id: existing.public_id, alt: existing.alt }
      : image;
  });
}

function populatedName(value: unknown): string {
  if (value && typeof value === 'object' && 'name' in value && typeof value.name === 'string') {
    return value.name;
  }
  return '';
}

function parseVariants(variantsStr: string): any[] {
  if (!variantsStr) return [];
  return variantsStr.split('||').map(v => {
    const parts = v.split(':');
    // format: label:mrp:sellingPrice:stock:sku:image
    return {
      label: parts[0] || '',
      mrp: parseFloat(parts[1]) || 0,
      sellingPrice: parseFloat(parts[2]) || 0,
      price: parseFloat(parts[2]) || 0,
      stock: parseInt(parts[3]) || 0,
      sku: parts[4] || parts[0] || '',
      image: parts.slice(5).join(':') || undefined,
      attributes: {},
    };
  }).filter(v => v.sku || v.label);
}

router.get('/products/export', requireAuth, requireRole('super_admin', 'inventory_staff'), async (_req: AuthedRequest, res: Response) => {
  try {
    const products = await Product.find({})
      .select('sku name barcode category subCategory brand mrp sellingPrice costPrice gst stock minStock shortDescription description weight warranty returnPolicy tags images status isFeatured isNewArrival isBestSeller isTrending metaTitle metaDescription variants')
      .populate('category', 'name')
      .populate('subCategory', 'name')
      .populate('brand', 'name')
      .sort({ sku: 1 })
      .lean();

    return res.json(products.map(product => ({
      SKU: product.sku,
      'Product Name': product.name,
      Barcode: product.barcode || '',
      Category: populatedName(product.category),
      'Sub Category': populatedName(product.subCategory),
      Brand: populatedName(product.brand),
      MRP: product.mrp,
      'Selling Price': product.sellingPrice,
      'Cost Price': product.costPrice ?? '',
      GST: product.gst ?? 0,
      Stock: product.stock ?? 0,
      'Min Stock': product.minStock ?? 0,
      'Short Description': product.shortDescription || '',
      Description: product.description || '',
      Weight: product.weight || '',
      Warranty: product.warranty || '',
      'Return Policy': product.returnPolicy || '',
      Tags: (product.tags || []).join(','),
      Images: (product.images || []).map(image => image.url).filter(Boolean).join('|'),
      Status: product.status,
      Featured: product.isFeatured,
      'New Arrival': product.isNewArrival,
      'Best Seller': product.isBestSeller,
      Trending: product.isTrending,
      'Meta Title': product.metaTitle || '',
      'Meta Description': product.metaDescription || '',
      Variants: (product.variants || []).map((v: any) => `${v.label||v.sku}:${v.mrp||0}:${v.sellingPrice||v.price||0}:${v.stock||0}:${v.sku}:${v.image||''}`).join('||'),
    })));
  } catch (error) {
    console.error('Failed to export products for bulk import:', error);
    return res.status(500).json({ error: 'Failed to export products' });
  }
});

router.post('/products', requireAuth, requireRole('super_admin', 'inventory_staff'), upload.single('file'), async (req: AuthedRequest, res: Response) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(req.file.buffer) as any);
  const sheet = workbook.worksheets[0];

  const results: { row: number; status: string; sku?: string; error?: string }[] = [];
  const missingImages: { row: number; sku: string; filename: string }[] = [];

  const headers: string[] = [];
  sheet.getRow(1).eachCell(cell => headers.push(String(cell.value || '').toLowerCase().trim()));

  const rows = sheet.rowCount;
  for (let i = 2; i <= rows; i++) {
    const row = sheet.getRow(i);
    const get = (col: string) => {
      const idx = headers.indexOf(col);
      if (idx === -1) return '';
      const val = row.getCell(idx + 1).value;
      return val != null ? String(val).trim() : '';
    };
    const getAlt = (...cols: string[]) => {
      for (const col of cols) { const v = get(col); if (v) return v; }
      return '';
    };

    const sku = getAlt('sku');
    if (!sku) { results.push({ row: i, status: 'skipped', error: 'No SKU' }); continue; }

    const name = getAlt('product name', 'name');
    if (!name) { results.push({ row: i, status: 'skipped', sku, error: 'No product name' }); continue; }

    const mrp = parseFloat(getAlt('mrp')) || 0;
    const sellingPrice = parseFloat(getAlt('selling price', 'price')) || mrp;
    const costPrice = parseFloat(getAlt('cost price', 'costprice')) || undefined;
    const gst = parseFloat(getAlt('gst')) || 0;
    const stock = parseInt(getAlt('stock')) || 0;
    const minStock = parseInt(getAlt('min stock', 'minstock')) || 0;
    const weight = getAlt('weight') || undefined;
    const tagsStr = getAlt('tags');
    const tags = tagsStr ? tagsStr.split(',').map(t => t.trim()).filter(Boolean) : [];
    const status = getAlt('status') || 'active';

    let categoryId: string | undefined;
    let subCategoryId: string | undefined;
    let brandId: string | undefined;
    try {
      categoryId = await resolveCategory(getAlt('category'));
      const subCategoryName = getAlt('sub category', 'subcategory');
      if (subCategoryName && categoryId) subCategoryId = await resolveCategory(subCategoryName, categoryId);
      brandId = await resolveBrand(getAlt('brand'));
    } catch {}

    let images: { url: string }[] = [];
    let pendingImages: string[] = [];
    const imagesCol = getAlt('images');
    if (imagesCol) {
      const imgRes = await resolveImages(imagesCol);
      images = imgRes.resolved;
      pendingImages = imgRes.pending;
      // Track missing images with row context
      for (const f of imgRes.pending) missingImages.push({ row: i, sku, filename: f });
    } else {
      for (let n = 1; n <= 20; n++) {
        const url = get(`image${n}`);
        if (!url) continue;
        if (url.startsWith('http')) {
          images.push({ url });
        } else {
          const media = await Media.findOne({ originalName: url });
          if (media) images.push({ url: media.url });
          else { missingImages.push({ row: i, sku, filename: url }); pendingImages.push(url); }
        }
      }
    }

    const hasVariantsColumn = headers.includes('variants');
    const parsedVariants = hasVariantsColumn ? parseVariants(getAlt('variants')) : undefined;

    try {
      const existing = await Product.findOne({ sku });
      const importImages = preserveExistingImages(images, existing?.images);
      const productData: any = {
        name, mrp, sellingPrice, stock, gst, minStock, weight, tags, status,
        ...(costPrice !== undefined && { costPrice }),
        description: getAlt('description'),
        shortDescription: getAlt('short description', 'shortdescription'),
        warranty: getAlt('warranty'),
        returnPolicy: getAlt('return policy', 'returnpolicy'),
        barcode: getAlt('barcode'),
        isFeatured: parseBool(getAlt('featured')),
        isNewArrival: parseBool(getAlt('new arrival', 'newarrival')),
        isBestSeller: parseBool(getAlt('best seller', 'bestseller')),
        isTrending: parseBool(getAlt('trending')),
        metaTitle: getAlt('meta title', 'metatitle'),
        metaDescription: getAlt('meta description', 'metadescription'),
        pendingImages,
        ...(categoryId && { category: categoryId }),
        ...(subCategoryId && { subCategory: subCategoryId }),
        ...(brandId && { brand: brandId }),
        ...(importImages.length && { images: importImages }),
        ...(parsedVariants !== undefined && { variants: parsedVariants }),
      };
      Object.keys(productData).forEach(k => productData[k] === undefined && delete productData[k]);

      if (existing) {
        await Product.findByIdAndUpdate(existing._id, productData);
        results.push({ row: i, status: 'updated', sku });
      } else {
        await Product.create({ ...productData, sku, slug: toSlug(name || sku) });
        results.push({ row: i, status: 'created', sku });
      }
    } catch (err: any) {
      results.push({ row: i, status: 'error', sku, error: err.message });
    }
  }

  const created = results.filter(r => r.status === 'created').length;
  const updated = results.filter(r => r.status === 'updated').length;
  const errors = results.filter(r => r.status === 'error').length;
  const skipped = results.filter(r => r.status === 'skipped').length;

  return res.json({ summary: { total: rows - 1, created, updated, errors, skipped }, results, missingImages });
});

router.post('/analyze', requireAuth, requireRole('super_admin', 'inventory_staff'), async (req: AuthedRequest, res: Response) => {
  try {
    const { skus } = req.body;
    if (!skus || !Array.isArray(skus)) return res.status(400).json({ error: 'Invalid payload' });
    const existing = await Product.find({ sku: { $in: skus } }, 'sku');
    return res.json({ existingSkus: existing.map(p => p.sku) });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/single', requireAuth, requireRole('super_admin', 'inventory_staff'), async (req: AuthedRequest, res: Response) => {
  try {
    const { rowData, override } = req.body;
    if (!rowData || !rowData.sku) return res.status(400).json({ error: 'Missing SKU in rowData' });
    const { sku } = rowData;

    const existing = await Product.findOne({ sku });
    if (existing && !override) {
      return res.json({ status: 'skipped', sku, message: 'Product exists and override is false' });
    }

    const name = rowData.name || rowData['product name'];
    if (!name) return res.status(400).json({ status: 'error', sku, error: 'No product name' });

    let categoryId: string | undefined;
    let subCategoryId: string | undefined;
    let brandId: string | undefined;
    try {
      categoryId = await resolveCategory(rowData.category);
      const subCatName = rowData.subCategory || rowData['sub category'] || rowData.subcategory;
      if (subCatName) subCategoryId = await resolveCategory(subCatName, categoryId);
      brandId = await resolveBrand(rowData.brand);
    } catch {}

    const imgRes = await resolveImages(rowData.images || '');
    const importImages = preserveExistingImages(imgRes.resolved, existing?.images);
    const mrp = parseFloat(rowData.mrp) || 0;

    const hasVariantsField = 'variants' in rowData && rowData.variants !== undefined;
    const productData: any = {
      name, mrp,
      sellingPrice: parseFloat(rowData.sellingPrice || rowData.price || rowData['selling price']) || mrp,
      costPrice: parseFloat(rowData.costPrice || rowData['cost price']) || undefined,
      stock: parseInt(rowData.stock) || 0,
      description: rowData.description || '',
      shortDescription: rowData.shortDescription || rowData['short description'] || '',
      weight: rowData.weight || undefined,
      warranty: rowData.warranty || '',
      returnPolicy: rowData.returnPolicy || rowData['return policy'] || '',
      barcode: rowData.barcode || '',
      tags: rowData.tags ? rowData.tags.split(',').map((t: string) => t.trim()).filter(Boolean) : [],
      gst: parseFloat(rowData.gst) || 0,
      minStock: parseInt(rowData.minStock || rowData['min stock']) || 0,
      status: rowData.status || 'active',
      isFeatured: parseBool(String(rowData.featured || '')),
      isNewArrival: parseBool(String(rowData.newArrival || rowData['new arrival'] || '')),
      isBestSeller: parseBool(String(rowData.bestSeller || rowData['best seller'] || '')),
      isTrending: parseBool(String(rowData.trending || '')),
      metaTitle: rowData.metaTitle || rowData['meta title'] || '',
      metaDescription: rowData.metaDescription || rowData['meta description'] || '',
      pendingImages: imgRes.pending,
      ...(hasVariantsField && { variants: parseVariants(String(rowData.variants || '')) }),
      ...(categoryId && { category: categoryId }),
      ...(subCategoryId && { subCategory: subCategoryId }),
      ...(brandId && { brand: brandId }),
      ...(importImages.length && { images: importImages }),
    };
    Object.keys(productData).forEach(k => productData[k] === undefined && delete productData[k]);

    if (existing && override) {
      await Product.findByIdAndUpdate(existing._id, productData);
      return res.json({ status: 'updated', sku, missingImages: imgRes.pending });
    } else {
      await Product.create({ ...productData, sku, slug: toSlug(name || sku) });
      return res.json({ status: 'created', sku, missingImages: imgRes.pending });
    }
  } catch (err: any) {
    return res.status(500).json({ status: 'error', sku: req.body?.rowData?.sku, error: err.message });
  }
});

export default router;

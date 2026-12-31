import { Router, Request, Response } from 'express';
import { Category } from '../models/category';
import { Product } from '../models/product';
import { CategoryProductOrder } from '../models/categoryProductOrder';
import { requireAuth, requireRole } from '../middleware/auth';
import { validate, CategorySchema } from '../utils/validation';

const router = Router();

// GET /categories — includes firstProductImage fallback
router.get('/', async (req: Request, res: Response) => {
  const { limit, page, parent } = req.query;

  let query: any = {};
  if (parent === 'null') query.parent = null;
  else if (parent) query.parent = parent;

  let catsQuery = Category.find(query).populate('parent', 'name slug').sort({ sortOrder: 1, name: 1 });

  if (limit) {
    const l = parseInt(limit as string) || 10;
    const p = parseInt(page as string) || 1;
    catsQuery = catsQuery.skip((p - 1) * l).limit(l);
  }

  const cats = await catsQuery;

  // Batch fetch one product image per category efficiently using aggregation
  const catIds = cats.map(c => c._id);
  const products = await Product.aggregate([
    { $match: { category: { $in: catIds }, status: 'active', 'images.0': { $exists: true } } },
    { $group: { _id: '$category', images: { $first: '$images' } } }
  ]);

  const imageMap: Record<string, string> = {};
  for (const p of products) {
    if (p._id && p.images && p.images[0]) {
      imageMap[p._id.toString()] = p.images[0].url;
    }
  }

  const activeProductCounts: Record<string, number> = {};
  if (req.query.includeProductCounts === 'true') {
    const counts = await Product.aggregate([
      { $match: { category: { $in: catIds }, status: 'active' } },
      { $group: { _id: '$category', count: { $sum: 1 } } },
    ]);
    for (const entry of counts) {
      activeProductCounts[entry._id.toString()] = entry.count;
    }
  }

  const enriched = cats.map(cat => {
    const c = cat.toObject() as any;
    c.isFallbackImage = !c.image && !!imageMap[cat._id.toString()];
    if (!c.image) c.image = imageMap[cat._id.toString()] || null;
    if (req.query.includeProductCounts === 'true') {
      c.activeProductCount = activeProductCounts[cat._id.toString()] || 0;
    }
    return c;
  });

  return res.json(enriched);
});

router.put('/reorder', requireAuth, requireRole('super_admin', 'inventory_staff'), async (req: Request, res: Response) => {
  const { ids } = req.body as { ids: string[] };
  if (!Array.isArray(ids)) return res.status(400).json({ error: 'ids array required' });
  await Promise.all(ids.map((id, i) => Category.findByIdAndUpdate(id, { sortOrder: i })));
  return res.json({ success: true });
});

router.put('/product-order/:categoryId', requireAuth, requireRole('super_admin', 'inventory_staff'), async (req: Request, res: Response) => {
  const { productIds } = req.body as { productIds: string[] };
  if (!Array.isArray(productIds)) return res.status(400).json({ error: 'productIds array required' });
  await CategoryProductOrder.findOneAndUpdate(
    { category: req.params.categoryId },
    { productIds },
    { upsert: true, new: true }
  );
  return res.json({ success: true });
});

router.get('/product-order/:categoryId', requireAuth, requireRole('super_admin', 'inventory_staff'), async (req: Request, res: Response) => {
  const order = await CategoryProductOrder.findOne({ category: req.params.categoryId }).lean();
  return res.json(order?.productIds || []);
});

router.post('/', requireAuth, requireRole('super_admin', 'inventory_staff'), validate(CategorySchema), async (req: Request, res: Response) => {
  try {
    const cat = await Category.create(req.body);
    return res.status(201).json(cat);
  } catch (err: any) {
    return res.status(400).json({ error: err.message });
  }
});

router.put('/:id', requireAuth, requireRole('super_admin', 'inventory_staff'), validate(CategorySchema.partial()), async (req: Request, res: Response) => {
  const cat = await Category.findByIdAndUpdate(req.params.id, req.body, { new: true });
  if (!cat) return res.status(404).json({ error: 'Not found' });
  return res.json(cat);
});

router.delete('/:id', requireAuth, requireRole('super_admin'), async (req: Request, res: Response) => {
  const [hasChild, hasProduct] = await Promise.all([
    Category.exists({ parent: req.params.id }),
    Product.exists({ $or: [{ category: req.params.id }, { subCategory: req.params.id }] }),
  ]);
  if (hasChild) {
    return res.status(409).json({ error: 'Cannot delete a category that still has subcategories. Delete or reassign them first.' });
  }
  if (hasProduct) {
    return res.status(409).json({ error: 'Cannot delete a category that still has products assigned. Reassign or remove those products first.' });
  }
  await Category.findByIdAndDelete(req.params.id);
  return res.json({ success: true });
});

export default router;

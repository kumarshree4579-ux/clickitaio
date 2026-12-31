import { Router, Request, Response } from 'express';
import { Types } from 'mongoose';
import { Category } from '../models/category';
import { Product } from '../models/product';
import { CategoryProductOrder } from '../models/categoryProductOrder';
import { SearchEvent } from '../models/searchEvent';
import { requireAuth, requireRole, optionalAuth, AuthedRequest } from '../middleware/auth';
import { validate, ProductSchema } from '../utils/validation';
import { findTypoSuggestion, getSearchSignatures, getTrackableSearchQuery, normalizeSearchText } from '../utils/productSearch';

const router = Router();

router.get('/', async (req: Request, res: Response) => {
  try {
    const { page = '1', limit = '20', q, category, subCategory, brand, status = 'active', featured, newArrival, bestSeller, missingImages, searchEventId } = req.query as any;
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const filter: any = {};
    if (status !== 'all') filter.status = status;
    if (q) filter.$text = { $search: q };
    if (category) {
      const categoryValues = [...new Set(String(category).split(',').map(value => value.trim()).filter(Boolean))];
      if (!categoryValues.length) {
        return res.json({ items: [], total: 0, page: parseInt(page), limit: parseInt(limit) });
      }
      const categoryIds = categoryValues.filter(value => Types.ObjectId.isValid(value));
      const categorySlugs = categoryValues.filter(value => !Types.ObjectId.isValid(value));
      const categoryConditions: any[] = [];
      if (categoryIds.length) categoryConditions.push({ _id: { $in: categoryIds } });
      if (categorySlugs.length) categoryConditions.push({ slug: { $in: categorySlugs } });

      const requestedCategories = await Category.find({ $or: categoryConditions }).select('_id slug').lean();
      const matchedValues = new Set(requestedCategories.flatMap(category => [category._id.toString(), category.slug]));
      if (categoryValues.some(value => !matchedValues.has(value))) {
        return res.json({ items: [], total: 0, page: parseInt(page), limit: parseInt(limit) });
      }

      const includedCategoryIds = new Set(requestedCategories.map(category => category._id.toString()));
      let parentIds = [...includedCategoryIds];
      while (parentIds.length) {
        const children = await Category.find({ parent: { $in: parentIds } }).select('_id').lean();
        parentIds = children
          .map(child => child._id.toString())
          .filter(id => !includedCategoryIds.has(id));
        parentIds.forEach(id => includedCategoryIds.add(id));
      }
      filter.category = { $in: [...includedCategoryIds] };
    }
    if (subCategory) filter.subCategory = subCategory;
    if (brand) filter.brand = brand;
    if (featured === 'true') filter.isFeatured = true;
    if (newArrival === 'true') filter.isNewArrival = true;
    if (bestSeller === 'true') filter.isBestSeller = true;
    if (missingImages === 'true') {
      filter.$or = [{ images: { $size: 0 } }, { images: { $exists: false } }];
    }
    const [items, total] = await Promise.all([
      Product.find(filter, q ? { score: { $meta: 'textScore' } } : {})
        .populate('category', 'name slug')
        .populate('subCategory', 'name slug')
        .populate('brand', 'name')
        .skip(skip)
        .limit(parseInt(limit))
        .sort(q ? { score: { $meta: 'textScore' }, createdAt: -1 } : { createdAt: -1 }),
      Product.countDocuments(filter),
    ]);

    // Apply custom category product order if single category filter
    let orderedItems = items;
    if (category && !q) {
      const singleCatId = filter.category?.$in?.length === 1 ? filter.category.$in[0] : null;
      if (singleCatId) {
        const order = await CategoryProductOrder.findOne({ category: singleCatId }).lean();
        if (order?.productIds?.length) {
          const idOrder = order.productIds.map((id: any) => id.toString());
          orderedItems = [...items].sort((a, b) => {
            const ai = idOrder.indexOf(a._id.toString());
            const bi = idOrder.indexOf(b._id.toString());
            if (ai === -1 && bi === -1) return 0;
            if (ai === -1) return 1;
            if (bi === -1) return -1;
            return ai - bi;
          });
        }
      }
    }

    let suggestion: string | null = null;
    if (q && total === 0) {
      const signatures = getSearchSignatures(String(q));
      if (signatures.length) {
        const candidates = await Product.find({
          status: 'active',
          searchSignatures: { $in: signatures },
        }).select('name tags +searchTokens').limit(250).lean();
        suggestion = findTypoSuggestion(
          String(q),
          candidates.flatMap(product => product.searchTokens || [])
        );
      }
    }

    const trackableQuery = typeof q === 'string' ? getTrackableSearchQuery(q) : null;
    if (
      trackableQuery
      && typeof searchEventId === 'string'
      && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(searchEventId)
    ) {
      try {
        await SearchEvent.updateOne(
          { eventId: searchEventId },
          {
            $setOnInsert: {
              eventId: searchEventId,
              query: trackableQuery,
              normalizedQuery: normalizeSearchText(trackableQuery),
              resultCount: total,
            },
          },
          { upsert: true }
        );
      } catch (error) {
        if ((error as { code?: number }).code !== 11000) {
          console.error('Failed to record submitted search analytics:', error);
        }
      }
    }

    return res.json({ items: orderedItems, total, page: parseInt(page), limit: parseInt(limit), suggestion });
  } catch (err) {
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /products/suggest?q= — autocomplete grouped by category, max 8 total
router.get('/suggest', async (req: Request, res: Response) => {
  const { q } = req.query as any;
  if (!q || String(q).trim().length < 2) return res.json([]);
  try {
    const term = String(q).trim();
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const exactRegex = new RegExp(`^${escaped}`, 'i');   // starts with query
    const wordRegex  = new RegExp(`\\b${escaped}`, 'i'); // word boundary match
    const anyRegex   = new RegExp(escaped, 'i');          // anywhere match

    const products = await Product.find(
      { status: 'active', $or: [{ name: anyRegex }, { tags: anyRegex }] },
      'name slug images category sellingPrice mrp'
    ).populate('category', 'name').limit(40).lean();

    // Score each product: 3 = starts with query, 2 = word boundary, 1 = partial
    const scored = products.map(p => {
      let score = 1;
      if (exactRegex.test(p.name)) score = 3;
      else if (wordRegex.test(p.name)) score = 2;
      return { p, score };
    });
    scored.sort((a, b) => b.score - a.score);

    // Group by category preserving relevance order, max 3 per category
    const groups: Record<string, { categoryName: string; items: any[] }> = {};
    const groupOrder: string[] = [];
    for (const { p } of scored) {
      const cat = p.category as any;
      const key = cat?._id?.toString() || '__none__';
      const label = cat?.name || 'Other';
      if (!groups[key]) { groups[key] = { categoryName: label, items: [] }; groupOrder.push(key); }
      if (groups[key].items.length < 3) {
        groups[key].items.push({
          _id: p._id, name: p.name,
          image: (p.images as any[])[0]?.url || null,
          sellingPrice: p.sellingPrice, mrp: p.mrp,
        });
      }
    }

    // Cap total at 8, preserving relevance group order
    const result: any[] = [];
    let total = 0;
    for (const key of groupOrder) {
      if (total >= 8) break;
      const slice = groups[key].items.slice(0, 8 - total);
      result.push({ categoryName: groups[key].categoryName, items: slice });
      total += slice.length;
    }
    return res.json(result);
  } catch {
    return res.status(500).json([]);
  }
});

router.get('/:id', optionalAuth, async (req: AuthedRequest, res: Response) => {
  const product = await Product.findById(req.params.id).populate('category subCategory brand');
  const isCatalogStaff = Boolean(req.user && ['super_admin', 'inventory_staff'].includes(req.user.role));
  if (!product || (!isCatalogStaff && product.status !== 'active')) {
    return res.status(404).json({ error: 'Not found' });
  }
  return res.json(product);
});

router.post('/', requireAuth, requireRole('super_admin', 'inventory_staff'), validate(ProductSchema), async (req: AuthedRequest, res: Response) => {
  try {
    const product = await Product.create(req.body);
    return res.status(201).json(product);
  } catch (err: any) {
    return res.status(400).json({ error: err.message });
  }
});

router.put('/:id', requireAuth, requireRole('super_admin', 'inventory_staff'), async (req: AuthedRequest, res: Response) => {
  try {
    // Validate only the keys the client actually sent — never let Zod defaults
    // (e.g. images: [], tags: []) overwrite existing data on a partial update.
    const sentKeys = Object.keys(req.body);
    const partialResult = ProductSchema.partial().safeParse(req.body);
    if (!partialResult.success) {
      const details = partialResult.error.issues.map((e: any) => ({ field: e.path.join('.'), message: e.message }));
      return res.status(400).json({ error: details[0] ? `${details[0].field}: ${details[0].message}` : 'Validation failed', details });
    }
    const patch: Record<string, unknown> = {};
    for (const key of sentKeys) {
      if (key in partialResult.data) patch[key] = (partialResult.data as any)[key];
    }
    const product = await Product.findByIdAndUpdate(req.params.id, { $set: patch }, { new: true, runValidators: true });
    if (!product) return res.status(404).json({ error: 'Not found' });
    return res.json(product);
  } catch (err: unknown) {
    if (typeof err === 'object' && err !== null && 'code' in err && (err as { code?: number }).code === 11000) {
      return res.status(409).json({ error: 'A product with this SKU or slug already exists.' });
    }
    if (err instanceof Error && err.name === 'CastError') {
      return res.status(400).json({ error: 'Invalid product ID.' });
    }
    return res.status(400).json({ error: err instanceof Error ? err.message : 'Could not update product.' });
  }
});

router.delete('/:id', requireAuth, requireRole('super_admin'), async (req: AuthedRequest, res: Response) => {
  await Product.findByIdAndDelete(req.params.id);
  return res.json({ success: true });
});

export default router;

/**
 * @route /reviews
 *
 * ## Endpoints
 *
 * ### GET /reviews/stats?productIds=id1,id2,...
 * Batch-fetch average rating and review count for multiple products in one
 * MongoDB aggregation. Used by SSR pages (home, product detail) to avoid
 * N+1 per-card fetches.
 * - Only `approved` reviews are counted.
 * - Returns `{ productId, avg, count }[]` — products with no reviews are
 *   omitted from the array (not returned as zero).
 * - Invalid ObjectIds in the query string are silently filtered out.
 *
 * ### GET /reviews?product=&status=&page=&limit=
 * Public paginated list. Defaults to `status=approved`.
 *
 * ### POST /reviews
 * Authenticated. Creates a review. Checks for duplicate (11000 → 400).
 * Sets `isVerifiedPurchase=true` when a matching delivered order is found.
 *
 * ### GET /reviews/admin  [super_admin]
 * All reviews regardless of status, for moderation.
 *
 * ### PUT /reviews/:id/status  [super_admin]
 * Approve or reject a review.
 *
 * ### DELETE /reviews/:id  [super_admin]
 * Hard-delete a review.
 */

import { Router, Request, Response } from 'express';
import { Types } from 'mongoose';
import { Review } from '../models/review';
import { Order } from '../models/order';
import { requireAuth, requireRole, AuthedRequest } from '../middleware/auth';
import { sanitizeText } from '../utils/sanitize';

const router = Router();

// Batch avg rating + count per product (approved reviews only)
router.get('/stats', async (req: Request, res: Response) => {
  const { productIds } = req.query as any;
  if (!productIds) return res.json([]);
  const ids = String(productIds).split(',').map(s => s.trim()).filter(s => {
    try { new Types.ObjectId(s); return true; } catch { return false; }
  });
  if (!ids.length) return res.json([]);
  try {
    const stats = await Review.aggregate([
      { $match: { product: { $in: ids.map(id => new Types.ObjectId(id)) }, status: 'approved' } },
      { $group: { _id: '$product', avg: { $avg: '$rating' }, count: { $sum: 1 } } },
    ]);
    return res.json(stats.map(s => ({ productId: s._id.toString(), avg: Math.round(s.avg * 10) / 10, count: s.count })));
  } catch {
    return res.json([]);
  }
});

router.get('/', async (req: Request, res: Response) => {
  const { product, status = 'approved', page = '1', limit = '10' } = req.query as any;
  const filter: any = { status };
  if (product) filter.product = product;
  const skip = (parseInt(page) - 1) * parseInt(limit);
  const [items, total] = await Promise.all([
    Review.find(filter).populate('customer', 'name email').sort({ createdAt: -1 }).skip(skip).limit(parseInt(limit)),
    Review.countDocuments(filter),
  ]);
  return res.json({ items, total });
});

router.post('/', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const { product, rating, orderId } = req.body;
    const title = sanitizeText(req.body.title);
    const body = sanitizeText(req.body.body);
    if (!product || !rating || !body) return res.status(400).json({ error: 'product, rating and body required' });
    const ratingNum = parseInt(rating);
    if (ratingNum < 1 || ratingNum > 5) return res.status(400).json({ error: 'Rating must be 1-5' });

    let isVerifiedPurchase = false;
    if (orderId) {
      const order = await Order.findOne({ _id: orderId, customer: req.user!.sub, status: { $in: ['delivered', 'completed'] } });
      if (order) isVerifiedPurchase = true;
    }

    const review = await Review.create({ product, customer: req.user!.sub, order: orderId, rating: ratingNum, title, body, isVerifiedPurchase });
    return res.status(201).json(review);
  } catch (err: any) {
    if (err.code === 11000) return res.status(400).json({ error: 'You have already reviewed this product' });
    return res.status(400).json({ error: err.message });
  }
});

router.get('/admin', requireAuth, requireRole('super_admin'), async (req: Request, res: Response) => {
  const { page = '1', limit = '50', status } = req.query as any;
  const skip = (parseInt(page) - 1) * parseInt(limit);
  const filter: any = {};
  if (status) filter.status = status;
  const [items, total] = await Promise.all([
    Review.find(filter).populate('customer', 'name email').populate('product', 'name').sort({ createdAt: -1 }).skip(skip).limit(parseInt(limit)),
    Review.countDocuments(filter),
  ]);
  return res.json({ items, total });
});

router.put('/:id/status', requireAuth, requireRole('super_admin'), async (req: Request, res: Response) => {
  const { status } = req.body;
  if (!['approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
  const review = await Review.findByIdAndUpdate(req.params.id, { status }, { new: true });
  if (!review) return res.status(404).json({ error: 'Not found' });
  return res.json(review);
});

router.delete('/:id', requireAuth, requireRole('super_admin'), async (req: Request, res: Response) => {
  await Review.findByIdAndDelete(req.params.id);
  return res.json({ success: true });
});

export default router;

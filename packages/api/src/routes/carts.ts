import { Router } from 'express';
import { Cart } from '../models/cart';
import { Product } from '../models/product';
import { requireAuth, requireRole } from '../middleware/auth';
import { verifyAccessToken } from '../utils/jwt';

const router = Router();

// Validate cart items — returns which product IDs are now inactive/unavailable
router.post('/validate', async (req, res) => {
  try {
    const { items } = req.body;
    if (!Array.isArray(items) || !items.length) return res.json({ unavailable: [] });
    const ids = [...new Set(items.map((i: any) => i._id).filter(Boolean))];
    const products = await Product.find({ _id: { $in: ids } }).select('_id status').lean();
    const activeIds = new Set(products.filter(p => p.status === 'active').map(p => p._id.toString()));
    const unavailable = ids.filter(id => !activeIds.has(String(id)));
    return res.json({ unavailable });
  } catch {
    return res.status(500).json({ unavailable: [] });
  }
});

// Sync cart from frontend to backend (supports both guests and authenticated users)
router.post('/sync', async (req, res) => {
  try {
    const { guestId, items, totalAmount } = req.body;

    let userId: string | null = null;
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      try {
        const decoded = verifyAccessToken(authHeader.slice(7)) as any;
        userId = decoded.sub;
      } catch {
        // invalid token — treat as guest
      }
    }

    if (!userId && !guestId) {
      return res.status(400).json({ error: 'Must provide guestId if not logged in' });
    }

    const query = userId ? { user: userId } : { guestId };
    const cart = await Cart.findOneAndUpdate(
      query,
      {
        user: userId || undefined,
        guestId: guestId || undefined,
        items: items || [],
        totalAmount: totalAmount || 0,
        lastActive: new Date(),
      },
      { new: true, upsert: true }
    );

    res.json(cart);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Admin: Get all carts with pagination and filters
router.get('/admin', requireAuth, requireRole('super_admin', 'order_manager'), async (req, res) => {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const query: any = {};
    const abandonedBefore = new Date(Date.now() - 2 * 60 * 60 * 1000);

    if (status === 'abandoned') {
      query.lastActive = { $lte: abandonedBefore };
      query['items.0'] = { $exists: true };
    } else if (status === 'active') {
      query.lastActive = { $gt: abandonedBefore };
    }

    const [carts, total] = await Promise.all([
      Cart.find(query)
        .populate('user', 'name email phone')
        .populate('items.product', 'name images mrp sellingPrice')
        .sort({ lastActive: -1 })
        .skip((Number(page) - 1) * Number(limit))
        .limit(Number(limit)),
      Cart.countDocuments(query),
    ]);

    const cartsWithStatus = carts.map(cart => ({
      ...cart.toObject(),
      isAbandoned: cart.lastActive.getTime() <= abandonedBefore.getTime() && cart.items.length > 0,
    }));

    res.json({ carts: cartsWithStatus, total, page: Number(page), totalPages: Math.ceil(total / Number(limit)) });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;

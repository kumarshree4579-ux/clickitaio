import { Router, Response } from 'express';
import { Product } from '../models/product';
import { StockMovement } from '../models/stockMovement';
import { requireAuth, requireRole, AuthedRequest } from '../middleware/auth';

const router = Router();

// GET /inventory — all products with stock and variant stock info
router.get('/', requireAuth, requireRole('super_admin', 'inventory_staff', 'order_manager'), async (_req, res: Response) => {
  try {
    const products = await Product.find({}, 'name sku stock minStock status variants.label variants.sku variants.stock').sort({ stock: 1 });
    return res.json(products);
  } catch (error) {
    console.error('Failed to fetch inventory:', error);
    return res.status(500).json({ error: 'Failed to load inventory.' });
  }
});

// GET /inventory/low-stock
router.get('/low-stock', requireAuth, requireRole('super_admin', 'inventory_staff', 'order_manager'), async (_req, res: Response) => {
  try {
    const safeVariants = { $cond: [{ $isArray: '$variants' }, '$variants', []] };
    const safeMinStock = { $ifNull: ['$minStock', 0] };
    const safeStock = { $ifNull: ['$stock', 0] };

    const products = await Product.find(
      {
        $or: [
          {
            $expr: {
              $and: [
                { $eq: [{ $size: safeVariants }, 0] },
                { $lte: [safeStock, safeMinStock] },
              ],
            },
          },
          {
            $expr: {
              $and: [
                { $gt: [{ $size: safeVariants }, 0] },
                {
                  $or: [
                    {
                      $lte: [
                        {
                          $sum: {
                            $map: {
                              input: safeVariants,
                              as: 'v',
                              in: { $ifNull: ['$$v.stock', 0] },
                            },
                          },
                        },
                        safeMinStock,
                      ],
                    },
                    {
                      $gt: [
                        {
                          $size: {
                            $filter: {
                              input: safeVariants,
                              as: 'v',
                              cond: { $lte: [{ $ifNull: ['$$v.stock', 0] }, safeMinStock] },
                            },
                          },
                        },
                        0,
                      ],
                    },
                  ],
                },
              ],
            },
          },
        ],
      },
      'name sku stock minStock status variants.label variants.sku variants.stock',
    ).sort({ stock: 1 });
    return res.json(products);
  } catch (error) {
    console.error('Failed to fetch low-stock inventory:', error);
    return res.status(500).json({ error: 'Failed to load low-stock inventory.' });
  }
});

// GET /inventory/:productId/movements
router.get('/:productId/movements', requireAuth, requireRole('super_admin', 'inventory_staff'), async (req, res: Response) => {
  try {
    const movements = await StockMovement.find({ product: req.params.productId })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate('createdBy', 'name email');
    return res.json(movements);
  } catch (error) {
    console.error('Failed to fetch stock movements:', error);
    return res.status(500).json({ error: 'Failed to load stock movements.' });
  }
});

// POST /inventory/:productId/adjust — manual stock adjustment
router.post('/:productId/adjust', requireAuth, requireRole('super_admin', 'inventory_staff'), async (req: AuthedRequest, res: Response) => {
  try {
    const { qty, note, type = 'adjustment', variantSku } = req.body as {
      qty?: unknown;
      note?: string;
      type?: 'purchase' | 'sale' | 'adjustment' | 'return' | 'transfer';
      variantSku?: string;
    };

    const parsedQty = Number(qty);
    if (!Number.isInteger(parsedQty) || parsedQty === 0) {
      return res.status(400).json({ error: 'Quantity adjustment must be a non-zero whole number.' });
    }
    if (!['purchase', 'sale', 'adjustment', 'return', 'transfer'].includes(type)) {
      return res.status(400).json({ error: 'Invalid movement type.' });
    }

    const product = await Product.findById(req.params.productId);
    if (!product) return res.status(404).json({ error: 'Product not found' });

    let before: number;
    let after: number;
    let movementNote = note?.trim() || '';

    if (variantSku) {
      const variant = product.variants.find(v => v.sku === variantSku);
      if (!variant) return res.status(404).json({ error: 'Variant not found' });
      before = Number(variant.stock || 0);
      after = before + parsedQty;
      if (after < 0) return res.status(400).json({ error: 'Variant stock cannot go below 0' });
      variant.stock = after;
      movementNote = movementNote ? `${variant.label || variantSku}: ${movementNote}` : `Variant: ${variant.label || variantSku}`;
    } else {
      before = Number(product.stock || 0);
      after = before + parsedQty;
      if (after < 0) return res.status(400).json({ error: 'Stock cannot go below 0' });
      product.stock = after;
    }

    await product.save();

    const movement = await StockMovement.create({
      product: product._id,
      type,
      qty: parsedQty,
      before,
      after,
      note: movementNote || undefined,
      createdBy: req.user!.sub,
    });

    return res.json({ product, movement });
  } catch (err: unknown) {
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Stock adjustment failed' });
  }
});

export default router;

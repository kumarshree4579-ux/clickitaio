import { Router, Response } from 'express';
import { Order } from '../models/order';
import { Product } from '../models/product';
import { Category } from '../models/category';
import { Brand } from '../models/brand';
import { User } from '../models/user';
import { SearchEvent } from '../models/searchEvent';
import { requireAuth, requireRole } from '../middleware/auth';

const router = Router();

// GET /reports/summary
router.get('/summary', requireAuth, requireRole('super_admin', 'order_manager'), async (_req, res: Response) => {
  try {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [
      todayOrders, todaySales,
      monthOrders, monthSales,
      totalOrders, activeOrders, pendingOrders, deliveredOrders, cancelledOrders,
      totalProducts, outOfStock, lowStock,
      totalCustomers,
    ] = await Promise.all([
      Order.countDocuments({ createdAt: { $gte: todayStart }, status: { $ne: 'cancelled' } }),
      Order.aggregate([{ $match: { createdAt: { $gte: todayStart }, paymentStatus: 'paid' } }, { $group: { _id: null, total: { $sum: '$total' } } }]),
      Order.countDocuments({ createdAt: { $gte: monthStart }, status: { $ne: 'cancelled' } }),
      Order.aggregate([{ $match: { createdAt: { $gte: monthStart }, paymentStatus: 'paid' } }, { $group: { _id: null, total: { $sum: '$total' } } }]),
      Order.countDocuments(),
      Order.countDocuments({ status: { $nin: ['cancelled', 'completed', 'delivered', 'refunded', 'returned', 'abandoned'] } }),
      Order.countDocuments({ status: 'pending' }),
      Order.countDocuments({ status: { $in: ['delivered', 'completed'] } }),
      Order.countDocuments({ status: 'cancelled' }),
      Product.countDocuments({ status: 'active' }),
      Product.countDocuments({ stock: 0 }),
      Product.countDocuments({
        $expr: {
          $and: [
            { $gt: [{ $ifNull: ['$minStock', 0] }, 0] },
            { $lte: [{ $ifNull: ['$stock', 0] }, { $ifNull: ['$minStock', 0] }] },
          ],
        },
      }),
      User.countDocuments({ role: 'customer' }),
    ]);

    return res.json({
      today: { orders: todayOrders, sales: todaySales[0]?.total || 0 },
      month: { orders: monthOrders, sales: monthSales[0]?.total || 0 },
      orders: { total: totalOrders, active: activeOrders, pending: pendingOrders, delivered: deliveredOrders, cancelled: cancelledOrders },
      products: { total: totalProducts, outOfStock, lowStock },
      customers: totalCustomers,
    });
  } catch (error) {
    console.error('Failed to build summary report:', error);
    return res.status(500).json({ error: 'Failed to load dashboard summary.' });
  }
});

// GET /reports/sales?days=30
router.get('/sales', requireAuth, requireRole('super_admin', 'order_manager'), async (req, res: Response) => {
  try {
    const parsedDays = Number.parseInt(String(req.query.days || '30'), 10);
    const days = Number.isFinite(parsedDays) ? Math.min(Math.max(parsedDays, 1), 365) : 30;
    const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const data = await Order.aggregate([
      { $match: { createdAt: { $gte: from }, paymentStatus: 'paid' } },
      { $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
        revenue: { $sum: '$total' },
        orders: { $sum: 1 },
      }},
      { $sort: { _id: 1 } },
    ]);

    return res.json(data);
  } catch (error) {
    console.error('Failed to build sales report:', error);
    return res.status(500).json({ error: 'Failed to load sales report.' });
  }
});

// GET /reports/top-products?limit=10
router.get('/top-products', requireAuth, requireRole('super_admin', 'order_manager'), async (req, res: Response) => {
  try {
    const parsedLimit = Number.parseInt(String(req.query.limit || '10'), 10);
    const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 100) : 10;

    const data = await Order.aggregate([
      { $match: { status: { $nin: ['cancelled', 'returned'] } } },
      { $unwind: '$items' },
      { $group: { _id: '$items.product', name: { $first: '$items.name' }, totalQty: { $sum: '$items.qty' }, totalRevenue: { $sum: { $multiply: ['$items.price', '$items.qty'] } } } },
      { $sort: { totalQty: -1 } },
      { $limit: limit },
    ]);

    return res.json(data);
  } catch (error) {
    console.error('Failed to build top-products report:', error);
    return res.status(500).json({ error: 'Failed to load top products.' });
  }
});

// GET /reports/catalog-summary — inventory_staff & super_admin
router.get('/catalog-summary', requireAuth, requireRole('super_admin', 'inventory_staff'), async (_req, res: Response) => {
  try {
    const [totalProducts, inactiveProducts, outOfStock, lowStock, totalCategories, totalBrands] = await Promise.all([
      Product.countDocuments({ status: 'active' }),
      Product.countDocuments({ status: { $ne: 'active' } }),
      Product.countDocuments({ stock: 0 }),
      Product.countDocuments({
        $expr: {
          $and: [
            { $gt: [{ $ifNull: ['$minStock', 0] }, 0] },
            { $lte: [{ $ifNull: ['$stock', 0] }, { $ifNull: ['$minStock', 0] }] },
          ],
        },
      }),
      Category.countDocuments(),
      Brand.countDocuments({ isActive: true }),
    ]);

    return res.json({
      products: { total: totalProducts, inactive: inactiveProducts, outOfStock, lowStock },
      categories: totalCategories,
      brands: totalBrands,
    });
  } catch (error) {
    console.error('Failed to build catalog summary:', error);
    return res.status(500).json({ error: 'Failed to load inventory summary.' });
  }
});

// GET /reports/low-stock-products?limit=10
router.get('/low-stock-products', requireAuth, requireRole('super_admin', 'order_manager', 'inventory_staff'), async (req, res: Response) => {
  try {
    const parsedLimit = Number.parseInt(String(req.query.limit || '10'), 10);
    const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 100) : 10;

    const data = await Product.find({
      $expr: {
        $and: [
          { $gt: [{ $ifNull: ['$minStock', 0] }, 0] },
          { $lte: [{ $ifNull: ['$stock', 0] }, { $ifNull: ['$minStock', 0] }] },
        ],
      },
    }).sort({ stock: 1 }).limit(limit).select('name stock minStock image sku');

    return res.json(data);
  } catch (error) {
    console.error('Failed to fetch low-stock products:', error);
    return res.status(500).json({ error: 'Failed to load low-stock products.' });
  }
});

// GET /reports/searches?days=30&limit=50
router.get('/searches', requireAuth, requireRole('super_admin'), async (req, res: Response) => {
  const requestedDays = Number.parseInt(String(req.query.days || '30'), 10);
  const days = [7, 14, 30, 90].includes(requestedDays) ? requestedDays : 30;
  const requestedLimit = Number.parseInt(String(req.query.limit || '50'), 10);
  const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 100) : 50;
  const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  try {
    const [report] = await SearchEvent.aggregate([
      { $match: { createdAt: { $gte: from } } },
      {
        $facet: {
          trends: [
            {
              $group: {
                _id: '$normalizedQuery',
                query: { $first: '$query' },
                searches: { $sum: 1 },
                noResultSearches: { $sum: { $cond: [{ $eq: ['$resultCount', 0] }, 1, 0] } },
                lastSearched: { $max: '$createdAt' },
              },
            },
            { $sort: { searches: -1, query: 1 } },
            { $limit: limit },
          ],
          noResults: [
            { $match: { resultCount: 0 } },
            {
              $group: {
                _id: '$normalizedQuery',
                query: { $first: '$query' },
                searches: { $sum: 1 },
                lastSearched: { $max: '$createdAt' },
              },
            },
            { $sort: { searches: -1, query: 1 } },
            { $limit: limit },
          ],
          totals: [
            {
              $group: {
                _id: null,
                searches: { $sum: 1 },
                noResultSearches: { $sum: { $cond: [{ $eq: ['$resultCount', 0] }, 1, 0] } },
              },
            },
          ],
        },
      },
    ]);

    return res.json({
      searches: report?.totals[0]?.searches || 0,
      noResultSearches: report?.totals[0]?.noResultSearches || 0,
      trends: report?.trends || [],
      noResults: report?.noResults || [],
    });
  } catch (error) {
    console.error('Failed to load search analytics report:', error);
    return res.status(500).json({ error: 'Failed to load search analytics report' });
  }
});

export default router;

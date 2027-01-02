import express from 'express';
import dotenv from 'dotenv';
dotenv.config();
import cors from 'cors';
import mongoose from 'mongoose';
import authRoutes from './routes/auth';
import uploadsRoutes from './routes/uploads';
import productsRoutes from './routes/products';
import categoriesRoutes from './routes/categories';
import brandsRoutes from './routes/brands';
import ordersRoutes from './routes/orders';
import addressesRoutes from './routes/addresses';
import inventoryRoutes from './routes/inventory';
import invoicesRoutes from './routes/invoices';
import couponsRoutes from './routes/coupons';
import reviewsRoutes from './routes/reviews';
import pagesRoutes from './routes/pages';
import reportsRoutes from './routes/reports';
import wishlistRoutes from './routes/wishlist';
import bannersRoutes from './routes/banners';
import importRoutes from './routes/import';
import mediaRoutes from './routes/media';
import notificationsRoutes from './routes/notifications';
import settingsRoutes from './routes/settings';
import cartsRoutes from './routes/carts';
import usersRoutes from './routes/users';
import eventsRoutes from './routes/events';
import { ensureProductSearchIndex } from './services/productSearchIndex';
import { ensureUserIndexes } from './services/userIndexes';

let userIndexesPromise: Promise<void> | null = null;

// ── Startup validation ─────────────────────────────────
const app = express();
app.set('trust proxy', 1); // Trust the first proxy to resolve express-rate-limit ERR_ERL_UNEXPECTED_X_FORWARDED_FOR error

// ── CORS — restrict to known origins from env ─────
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map(o => o.trim())
  .filter(Boolean);

app.use(cors({
  origin: (origin, cb) => {
    if (!origin || !process.env.ALLOWED_ORIGINS || allowedOrigins.includes(origin)) return cb(null, true);
    cb(new Error(`CORS: origin ${origin} not allowed`));
  },
  credentials: true,
}));

// Raw body for Razorpay webhook signature verification — must be before express.json()
app.use('/orders/webhook/razorpay', express.raw({ type: 'application/json' }), (req: any, _res, next) => {
  req.rawBody = req.body;
  req.body = {};
  next();
});

app.use(express.json({ limit: '2mb' }));

app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.use(async (_req, res, next) => {
  if (!process.env.MONGO_URI) {
    return res.status(503).json({ error: 'MONGO_URI is not configured' });
  }
  if (mongoose.connection.readyState === 1) return next();
  try {
    await mongoose.connect(process.env.MONGO_URI);
    userIndexesPromise ??= ensureUserIndexes();
    await userIndexesPromise.catch(error => {
      console.error('User index migration failed:', error);
      userIndexesPromise = null;
    });
    return next();
  } catch (error) {
    console.error('MongoDB connection error', error);
    return res.status(503).json({ error: 'Database unavailable' });
  }
});
app.use('/auth', authRoutes);
app.use('/api/auth', authRoutes);
app.use('/uploads', uploadsRoutes);
app.use('/products', productsRoutes);
app.use('/categories', categoriesRoutes);
app.use('/brands', brandsRoutes);
app.use('/orders', ordersRoutes);
app.use('/addresses', addressesRoutes);
app.use('/inventory', inventoryRoutes);
app.use('/invoices', invoicesRoutes);
app.use('/coupons', couponsRoutes);
app.use('/reviews', reviewsRoutes);
app.use('/pages', pagesRoutes);
app.use('/reports', reportsRoutes);
app.use('/wishlist', wishlistRoutes);
app.use('/banners', bannersRoutes);
app.use('/import', importRoutes);
app.use('/media', mediaRoutes);
app.use('/notifications', notificationsRoutes);
app.use('/settings', settingsRoutes);
app.use('/carts', cartsRoutes);
app.use('/users', usersRoutes);
app.use('/', eventsRoutes);

async function start() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required');
  await mongoose.connect(process.env.MONGO_URI);
  console.log('Connected to MongoDB');
  await ensureUserIndexes().catch(error => {
    console.error('User index migration failed:', error);
  });

  const port = process.env.PORT || '4000';
  app.listen(port, () => {
    console.log(`API listening on port ${port}`);
    void ensureProductSearchIndex().catch(error => {
      console.error('Product search index backfill failed; existing products may not have typo suggestions:', error);
    });
  });
}

export default app;

if (require.main === module) {
  start().catch(error => {
    console.error('API startup failed', error);
    process.exitCode = 1;
  });
}

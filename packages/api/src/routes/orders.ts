import { Router, Response } from 'express';
import { ClientSession, Types } from 'mongoose';
import Razorpay from 'razorpay';
import crypto from 'crypto';
import { IOrder, Order } from '../models/order';
import { Product } from '../models/product';
import { StockMovement } from '../models/stockMovement';
import { Coupon } from '../models/coupon';
import { Cart } from '../models/cart';
import { User } from '../models/user';
import { requireAuth, requireRole, AuthedRequest } from '../middleware/auth';
import { sendOrderConfirmationEmail, sendOrderCompletedEmail } from '../utils/mailer';
import { sendOrderConfirmedSms, sendOutForDeliverySms, sendOrderDeliveredSms } from '../utils/sms';
import { validate, OrderEditSchema, OrderSchema } from '../utils/validation';
import { StoreSettings, type IStoreSettings } from '../models/storeSettings';
import { sse } from '../services/sse';
import { sendNewOrderPush, sendCustomerPush } from '../services/webPush';
import { DailyCounter } from '../models/dailyCounter';

const router = Router();

async function runWithTimeout(task: Promise<unknown>, label: string, timeoutMs = 3500): Promise<void> {
  try {
    await Promise.race([
      task,
      new Promise<void>(resolve => setTimeout(resolve, timeoutMs)),
    ]);
  } catch (err) {
    console.error(`${label}:`, err);
  }
}

class OrderEditError extends Error {
  constructor(readonly statusCode: number, message: string) {
    super(message);
  }
}

async function genOrderNumber(): Promise<string> {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yy = String(now.getFullYear()).slice(-2);
  const dateKey = `order-${dd}${mm}${yy}`;
  const counter = await DailyCounter.findOneAndUpdate(
    { _id: dateKey },
    { $inc: { seq: 1 } },
    { upsert: true, new: true },
  );
  const seq = String(counter.seq).padStart(3, '0');
  return `ORDCK-${seq}${dd}${mm}${yy}`;
}

function getRazorpay() {
  const key_id = process.env.RAZORPAY_KEY_ID;
  const key_secret = process.env.RAZORPAY_KEY_SECRET;
  if (!key_id || !key_secret) throw new Error('Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.');
  return new Razorpay({ key_id, key_secret });
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function calculateOrderShipping(
  subtotal: number,
  settings: IStoreSettings | null,
  deliveryLocation?: { lat?: number; lng?: number },
): number {
  const ddp = settings?.distanceDeliveryPricing;
  if (ddp?.enabled) {
    if (subtotal >= ddp.freeAboveOrderAmount) return 0;
    const flatThreshold = ddp.applyBelowOrderAmount ?? ddp.flatFeeAboveOrderAmount;
    if (subtotal >= flatThreshold) return ddp.flatFee;
    if (
      settings?.storeLocation &&
      deliveryLocation?.lat != null &&
      deliveryLocation?.lng != null &&
      Number.isFinite(Number(deliveryLocation.lat)) &&
      Number.isFinite(Number(deliveryLocation.lng))
    ) {
      const km = haversineKm(
        settings.storeLocation.lat,
        settings.storeLocation.lng,
        Number(deliveryLocation.lat),
        Number(deliveryLocation.lng),
      );
      const rawFee = Math.round(km * ddp.ratePerKm);
      return Math.min(Math.max(rawFee, ddp.minFee), ddp.maxFee);
    }
    return settings?.deliveryCharge ?? 49;
  }

  const freeAbove = settings?.freeDeliveryAbove ?? 500;
  const charge = settings?.deliveryCharge ?? 49;
  return subtotal >= freeAbove ? 0 : charge;
}

async function getCustomer(userId: any) {
  return User.findById(userId).select('name email mobile').lean();
}

// ── Shared: deduct stock + record movements (idempotent via stockDeducted flag) ──
async function deductStockForOrder(order: IOrder): Promise<boolean> {
  for (const item of order.items) {
    const updated = item.variantSku
      ? await Product.findOneAndUpdate(
          { _id: item.product, variants: { $elemMatch: { sku: item.variantSku, stock: { $gte: item.qty } } } },
          { $inc: { 'variants.$.stock': -item.qty } },
          { new: true },
        )
      : await Product.findOneAndUpdate(
          { _id: item.product, stock: { $gte: item.qty } },
          { $inc: { stock: -item.qty } },
          { new: true },
        );
    if (!updated) return false;
    const updatedVariant = item.variantSku
      ? updated.variants.find(v => v.sku === item.variantSku)
      : undefined;
    const after = updatedVariant ? updatedVariant.stock : updated.stock;
    await StockMovement.create({
      product: item.product,
      type: 'sale',
      qty: -item.qty,
      before: after + item.qty,
      after,
      reference: order.orderNumber,
      createdBy: order.customer,
    });
  }
  return true;
}

// ── POST / — Create order ──────────────────────────────────────────────────
router.post('/', requireAuth, validate(OrderSchema), async (req: AuthedRequest, res: Response) => {
  try {
    const { items, address, paymentMethod, couponCode, notes, deliveryLocation } = req.body;
    const settings = await StoreSettings.findOne();
    if (paymentMethod === 'razorpay' && settings?.isOnlinePaymentEnabled === false) {
      return res.status(409).json({ error: 'Online payments are currently unavailable. Please choose another payment method.' });
    }

    const orderItems = [];
    let subtotal = 0;
    for (const item of items) {
      const product = await Product.findById(item._id);
      if (!product || product.status !== 'active') return res.status(400).json({ error: 'One or more items in your cart are no longer available. Please review your cart and try again.' });
      const variant = item.variantSku
        ? product.variants.find(candidate => candidate.sku === item.variantSku)
        : undefined;
      if (item.variantSku && !variant) {
        return res.status(400).json({ error: `The selected option for ${product.name} is no longer available.` });
      }
      const stock = variant ? variant.stock : product.stock;
      if (stock < item.qty) return res.status(400).json({ error: `Insufficient stock for ${product.name}` });
      const price = variant ? variant.sellingPrice || variant.price : product.sellingPrice;
      const mrp = variant?.mrp || product.mrp;
      const name = variant?.label ? `${product.name} (${variant.label})` : product.name;
      orderItems.push({
        product: product._id,
        name,
        sku: variant?.sku || product.sku,
        ...(variant ? { variantSku: variant.sku } : {}),
        image: variant?.image || product.images[0]?.url,
        price,
        mrp,
        qty: item.qty,
      });
      subtotal += price * item.qty;
    }

    const shippingCharge = calculateOrderShipping(subtotal, settings, deliveryLocation);
    let discount = 0;

    if (couponCode) {
      const coupon = await Coupon.findOne({ code: couponCode.toUpperCase(), isActive: true });
      if (coupon && (!coupon.expiresAt || coupon.expiresAt > new Date()) && (!coupon.usageLimit || coupon.usedCount < coupon.usageLimit)) {
        if (coupon.type === 'flat') discount = coupon.value;
        else if (coupon.type === 'percentage') {
          discount = Math.round((subtotal * coupon.value) / 100);
          if (coupon.maxDiscount) discount = Math.min(discount, coupon.maxDiscount);
        } else if (coupon.type === 'free_shipping') discount = shippingCharge;
        await Coupon.findByIdAndUpdate(coupon._id, { $inc: { usedCount: 1 } });
      }
    }

    const total = subtotal + shippingCharge - discount;
    const etaMinutes = settings?.estimatedDeliveryMinutes || 45;
    const estimatedDeliveryAt = new Date(Date.now() + etaMinutes * 60 * 1000);

    const order = await Order.create({
      orderNumber: await genOrderNumber(), customer: req.user!.sub, items: orderItems, address,
      deliveryLocation: deliveryLocation || undefined,
      estimatedDeliveryMinutes: etaMinutes,
      estimatedDeliveryAt,
      subtotal, shippingCharge, discount, total, couponCode, paymentMethod,
      paymentStatus: 'pending', status: paymentMethod === 'cod' ? 'received' : 'pending', notes,
      statusHistory: [{ status: paymentMethod === 'cod' ? 'received' : 'pending', at: new Date() }],
    });

    if (paymentMethod === 'cod') {
      const deducted = await deductStockForOrder(order);
      if (!deducted) return res.status(409).json({ error: `Insufficient stock for one or more items. Please review your cart.` });
      await Order.findByIdAndUpdate(order._id, { stockDeducted: true });
    }

    if (paymentMethod === 'cod') {
      await Cart.findOneAndDelete({ user: req.user!.sub });
      sse.broadcastToAdmins('new_order', order);
      void runWithTimeout(sendNewOrderPush(order), `Push failed for ${order.orderNumber}`);

      // Confirmation SMS + email
      const customer = await getCustomer(req.user!.sub);
      if (customer?.mobile) void sendOrderConfirmedSms(customer.mobile, 'Clickit').catch(() => {});
      if (customer?.email) void sendOrderConfirmationEmail(customer.email, order).catch(() => {});
    }

    if (paymentMethod === 'razorpay') {
      const rpOrder = await getRazorpay().orders.create({ amount: total * 100, currency: 'INR', receipt: order.orderNumber });
      const keyId = process.env.RAZORPAY_KEY_ID!;
      await Order.findByIdAndUpdate(order._id, { razorpayOrderId: rpOrder.id, razorpayKeyId: keyId });
      return res.status(201).json({ order: { ...order.toObject(), razorpayOrderId: rpOrder.id, razorpayKeyId: keyId }, razorpayOrderId: rpOrder.id, razorpayKeyId: keyId });
    }

    return res.status(201).json({ order });
  } catch (error) {
    console.error('Failed to create order:', error);
    return res.status(500).json({ error: "We couldn't place your order. Please try again." });
  }
});

// ── Shared: confirm a paid Razorpay order (idempotent) ────────────────────
async function confirmRazorpayOrder(orderId: Types.ObjectId, razorpayPaymentId: string): Promise<IOrder | null> {
  const order = await Order.findOneAndUpdate(
    { _id: orderId, paymentMethod: 'razorpay', paymentStatus: 'pending' },
    { paymentStatus: 'paid', status: 'confirmed', razorpayPaymentId, $push: { statusHistory: { status: 'confirmed', at: new Date(), note: 'Payment received' } } },
    { new: true },
  );
  if (!order) return null; // already confirmed (idempotent)

  if (!order.stockDeducted) {
    await deductStockForOrder(order);
    await Order.findByIdAndUpdate(order._id, { stockDeducted: true });
  }

  await Cart.findOneAndDelete({ user: order.customer });
  sse.broadcastToAdmins('new_order', order);
  void runWithTimeout(sendNewOrderPush(order), `Push failed for ${order.orderNumber}`);
  const customer = await getCustomer(order.customer);
  if (customer?.mobile) void sendOrderConfirmedSms(customer.mobile, 'Clickit').catch(() => {});
  if (customer?.email) void sendOrderConfirmationEmail(customer.email, order).catch(() => {});
  return order;
}

// ── POST /verify-payment ───────────────────────────────────────────────────
router.post('/verify-payment', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;
    if (
      !Types.ObjectId.isValid(orderId)
      || typeof razorpayOrderId !== 'string'
      || typeof razorpayPaymentId !== 'string'
      || typeof razorpaySignature !== 'string'
    ) {
      return res.status(400).json({ error: "We couldn't verify your payment. Please try again." });
    }

    const existingOrder = await Order.findOne({ _id: orderId, customer: req.user!.sub, paymentMethod: 'razorpay' });
    if (!existingOrder || existingOrder.razorpayOrderId !== razorpayOrderId) {
      return res.status(404).json({ error: "We couldn't find this payment order." });
    }

    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (!secret) return res.status(503).json({ error: 'Payment verification is not configured on the server.' });
    const expectedSig = crypto.createHmac('sha256', secret).update(`${razorpayOrderId}|${razorpayPaymentId}`).digest('hex');
    if (expectedSig !== razorpaySignature) return res.status(400).json({ error: "We couldn't verify your payment. Please try again or contact support if your account was charged." });

    // Already paid — idempotent success
    if (existingOrder.paymentStatus === 'paid') {
      return res.json({ success: true, order: existingOrder });
    }

    const order = await confirmRazorpayOrder(existingOrder._id as Types.ObjectId, razorpayPaymentId);
    // confirmRazorpayOrder returns null only if another process already confirmed it
    const finalOrder = order ?? await Order.findById(existingOrder._id);
    return res.json({ success: true, order: finalOrder });
  } catch (error) {
    console.error('Failed to verify order payment:', error);
    return res.status(500).json({ error: "We couldn't verify your payment. Please try again." });
  }
});

// ── POST /webhook/razorpay — Server-side webhook (raw body) ────────────────
router.post('/webhook/razorpay', async (req: any, res: Response) => {
  try {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) return res.status(503).json({ error: 'Webhook secret not configured.' });

    const sig = req.headers['x-razorpay-signature'] as string;
    const rawBody: Buffer = req.rawBody;
    if (!sig || !rawBody) return res.status(400).json({ error: 'Missing signature or body.' });

    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    if (expected !== sig) return res.status(400).json({ error: 'Invalid webhook signature.' });

    const event = JSON.parse(rawBody.toString());
    const entity = event?.payload?.payment?.entity;
    if (!entity) return res.json({ received: true });

    const razorpayOrderId: string = entity.order_id;
    const razorpayPaymentId: string = entity.id;

    if (event.event === 'payment.captured') {
      const order = await Order.findOne({ razorpayOrderId, paymentMethod: 'razorpay' });
      if (order && order.paymentStatus === 'pending') {
        await confirmRazorpayOrder(order._id as Types.ObjectId, razorpayPaymentId);
      }
    } else if (event.event === 'payment.failed') {
      await Order.findOneAndUpdate(
        { razorpayOrderId, paymentMethod: 'razorpay', paymentStatus: 'pending' },
        { paymentStatus: 'failed', $push: { statusHistory: { status: 'pending', at: new Date(), note: 'Payment failed — customer may retry' } } },
      );
    }

    return res.json({ received: true });
  } catch (error) {
    console.error('Webhook error:', error);
    return res.status(500).json({ error: 'Webhook processing failed.' });
  }
});

// ── POST /:id/switch-to-cod — Fallback after failed online payment ─────────
router.post('/:id/switch-to-cod', requireAuth, async (req: AuthedRequest, res: Response) => {
  if (!Types.ObjectId.isValid(req.params.id)) return res.status(404).json({ error: 'Order not found.' });
  try {
    const order = await Order.findOneAndUpdate(
      { _id: req.params.id, customer: req.user!.sub, paymentMethod: 'razorpay', paymentStatus: { $in: ['pending', 'failed'] }, status: 'pending' },
      { paymentMethod: 'cod', paymentStatus: 'pending', status: 'received', $push: { statusHistory: { status: 'received', at: new Date(), note: 'Switched to Cash on Delivery' } } },
      { new: true },
    );
    if (!order) return res.status(409).json({ error: 'This order cannot be switched to COD.' });

    if (!order.stockDeducted) {
      await deductStockForOrder(order);
      await Order.findByIdAndUpdate(order._id, { stockDeducted: true });
    }

    await Cart.findOneAndDelete({ user: req.user!.sub });
    sse.broadcastToAdmins('new_order', order);
    void runWithTimeout(sendNewOrderPush(order), `Push failed for ${order.orderNumber}`);
    const customer = await getCustomer(req.user!.sub);
    if (customer?.mobile) void sendOrderConfirmedSms(customer.mobile, 'Clickit').catch(() => {});
    if (customer?.email) void sendOrderConfirmationEmail(customer.email, order).catch(() => {});
    return res.json({ success: true, order });
  } catch (error) {
    console.error('Failed to switch to COD:', error);
    return res.status(500).json({ error: 'Could not switch to Cash on Delivery.' });
  }
});

// ── GET / ──────────────────────────────────────────────────────────────────
router.get('/', requireAuth, async (req: AuthedRequest, res: Response) => {
  const { page = '1', limit = '10', status, q, from, to } = req.query as Record<string, string | undefined>;
  const pageNum = Math.max(1, parseInt(page || '1', 10) || 1);
  const limitNum = Math.min(200, Math.max(1, parseInt(limit || '10', 10) || 10));
  const skip = (pageNum - 1) * limitNum;
  const filter: Record<string, unknown> = {};
  if (!['super_admin', 'order_manager'].includes(req.user!.role)) {
    filter.customer = req.user!.sub;
    // Show pending Razorpay orders so customers can retry, but exclude failed ones from list
  } else {
    // Admins never see unconfirmed Razorpay orders (payment pending/failed = not a real order yet)
    filter.$nor = [{ paymentMethod: 'razorpay', paymentStatus: { $in: ['pending', 'failed'] }, status: 'pending' }];
  }
  if (status) {
    if (status === 'running') {
      filter.status = { $nin: ['completed', 'cancelled', 'refunded', 'abandoned', 'delivered'] };
    } else if (status.includes(',')) {
      filter.status = { $in: status.split(',') };
    } else {
      filter.status = status;
    }
  }
  if (from || to) {
    const createdAt: Record<string, Date> = {};
    if (from) {
      const fromDate = new Date(from);
      if (!Number.isNaN(fromDate.getTime())) createdAt.$gte = fromDate;
    }
    if (to) {
      const toDate = new Date(to);
      if (!Number.isNaN(toDate.getTime())) {
        toDate.setHours(23, 59, 59, 999);
        createdAt.$lte = toDate;
      }
    }
    if (Object.keys(createdAt).length) filter.createdAt = createdAt;
  }
  if (q && q.trim()) {
    const escaped = q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    const matchingUsers = await User.find({
      $or: [{ name: regex }, { email: regex }, { mobile: regex }],
    })
      .select('_id')
      .lean();
    const userIds = matchingUsers.map(u => u._id);
    const searchOr: Record<string, unknown>[] = [
      { orderNumber: regex },
      { 'address.name': regex },
      { 'address.phone': regex },
    ];
    if (userIds.length) searchOr.push({ customer: { $in: userIds } });
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchOr }];
      delete filter.$or;
    } else {
      filter.$or = searchOr;
    }
  }
  const [items, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limitNum).populate('customer', 'name email mobile'),
    Order.countDocuments(filter),
  ]);
  return res.json({ items, total });
});

// ── GET /:id ───────────────────────────────────────────────────────────────
router.get('/:id', requireAuth, async (req: AuthedRequest, res: Response) => {
  const order = await Order.findById(req.params.id)
    .populate('customer', 'name email mobile')
    .populate('items.product', 'name slug')
    .populate('editHistory.editedBy', 'name email')
    .populate('statusHistory.changedBy', 'name email');
  if (!order) return res.status(404).json({ error: "We couldn't find this order." });
  const customerId = (order.customer as any)?._id?.toString() ?? order.customer.toString();
  if (!['super_admin', 'order_manager'].includes(req.user!.role) && customerId !== req.user!.sub) {
    return res.status(404).json({ error: "We couldn't find this order." });
  }
  return res.json(order);
});

// ── PUT /:id — Edit order ──────────────────────────────────────────────────
router.put('/:id', requireAuth, requireRole('super_admin', 'order_manager'), validate(OrderEditSchema), async (req: AuthedRequest, res: Response) => {
  if (!Types.ObjectId.isValid(req.params.id)) return res.status(404).json({ error: 'Order not found.' });
  let session: ClientSession | null = null;
  try {
    session = await Order.startSession();
    const editInput = OrderEditSchema.parse(req.body);
    const transactionResult: { order: IOrder | null } = { order: null };
    const settings = await StoreSettings.findOne();
    await session.withTransaction(async () => {
      const order = await Order.findById(req.params.id).session(session);
      if (!order) throw new OrderEditError(404, 'Order not found.');
      if (['cancelled', 'returned', 'refunded', 'abandoned'].includes(order.status)) {
        throw new OrderEditError(409, 'This order can no longer be edited.');
      }

      const itemKey = (productId: string, variantSku?: string) => `${productId}::${variantSku || ''}`;

      const oldItemsByKey = new Map<string, typeof order.items[number]>();
      const oldQuantities = new Map<string, number>();
      for (const item of order.items) {
        const key = itemKey(String(item.product), item.variantSku);
        if (!oldItemsByKey.has(key)) oldItemsByKey.set(key, item);
        oldQuantities.set(key, (oldQuantities.get(key) || 0) + item.qty);
      }

      const newItemsByKey = new Map(
        editInput.items.map(item => [itemKey(item.productId, item.variantSku), item] as const),
      );
      const itemsChanged = JSON.stringify([...oldQuantities.entries()].sort())
        !== JSON.stringify([...newItemsByKey.entries()].map(([k, item]) => [k, item.qty]).sort());
      if (itemsChanged && !['pending', 'received', 'confirmed', 'accepted', 'processing'].includes(order.status)) {
        throw new OrderEditError(409, 'Order items can only be changed before packing begins.');
      }

      const newProductIds = editInput.items
        .filter(item => !oldItemsByKey.has(itemKey(item.productId, item.variantSku)))
        .map(item => item.productId);
      const newProducts = await Product.find({ _id: { $in: newProductIds }, status: 'active' }).session(session);
      const newProductsById = new Map(newProducts.map(product => [String(product._id), product]));
      if (newProductsById.size !== new Set(newProductIds).size) {
        throw new OrderEditError(400, 'One or more selected products are unavailable.');
      }

      const updatedItems = editInput.items.map(item => {
        const key = itemKey(item.productId, item.variantSku);
        const previousItem = oldItemsByKey.get(key);
        if (previousItem) {
          return {
            product: new Types.ObjectId(item.productId),
            name: previousItem.name,
            sku: previousItem.sku,
            ...(previousItem.variantSku ? { variantSku: previousItem.variantSku } : {}),
            image: previousItem.image,
            price: previousItem.price,
            mrp: previousItem.mrp,
            qty: item.qty,
          };
        }
        const product = newProductsById.get(item.productId)!;
        const variant = item.variantSku
          ? product.variants.find(candidate => candidate.sku === item.variantSku)
          : undefined;
        if (item.variantSku && !variant) {
          throw new OrderEditError(400, `The selected option for ${product.name} is unavailable.`);
        }
        return {
          product: product._id,
          name: variant?.label ? `${product.name} (${variant.label})` : product.name,
          sku: variant?.sku || product.sku,
          ...(variant ? { variantSku: variant.sku } : {}),
          image: variant?.image || product.images?.[0]?.url,
          price: variant ? variant.sellingPrice || variant.price : product.sellingPrice,
          mrp: variant?.mrp || product.mrp,
          qty: item.qty,
        };
      });

      const subtotal = itemsChanged ? Math.round(updatedItems.reduce((sum, item) => sum + item.price * item.qty, 0) * 100) / 100 : order.subtotal;
      const shippingCharge = itemsChanged ? calculateOrderShipping(subtotal, settings, order.deliveryLocation) : order.shippingCharge;
      let discount = order.discount;
      if (itemsChanged) {
        const coupon = order.couponCode ? await Coupon.findOne({ code: order.couponCode }).session(session) : null;
        if (coupon) {
          if (subtotal < coupon.minOrderAmount) discount = 0;
          else if (coupon.type === 'flat') discount = coupon.value;
          else if (coupon.type === 'percentage') {
            discount = Math.round((subtotal * coupon.value) / 100);
            if (coupon.maxDiscount) discount = Math.min(discount, coupon.maxDiscount);
          } else discount = shippingCharge;
        }
        discount = Math.min(Math.max(0, discount || 0), subtotal + shippingCharge);
      }
      const total = itemsChanged ? Math.round((subtotal + shippingCharge - discount) * 100) / 100 : order.total;
      const totalChanged = Math.round(total * 100) !== Math.round(order.total * 100);
      if (totalChanged && (order.paymentStatus === 'paid' || (order.paymentMethod === 'razorpay' && Boolean(order.razorpayOrderId)))) {
        throw new OrderEditError(409, 'This order total cannot change after payment or payment checkout has started.');
      }

      const oldAddress = JSON.parse(JSON.stringify(order.address));
      const address = { ...editInput.address, line2: editInput.address.line2?.trim() || undefined };
      const addressChanged = JSON.stringify(oldAddress) !== JSON.stringify(address);
      if (addressChanged && ['assigned_delivery', 'shipped', 'out_for_delivery', 'delivered', 'completed'].includes(order.status)) {
        throw new OrderEditError(409, 'Delivery address cannot be changed after the order is assigned for delivery.');
      }

      const oldNotes = order.notes || '';
      const notes = editInput.notes?.trim() || undefined;
      const changes: { field: string; oldValue: unknown; newValue: unknown }[] = [];
      const oldItems = order.items.map(item => ({ productId: String(item.product), variantSku: item.variantSku, name: item.name, sku: item.sku, price: item.price, mrp: item.mrp, qty: item.qty }));
      const newItems = updatedItems.map(item => ({ productId: String(item.product), variantSku: item.variantSku, name: item.name, sku: item.sku, price: item.price, mrp: item.mrp, qty: item.qty }));
      if (JSON.stringify(oldItems) !== JSON.stringify(newItems)) changes.push({ field: 'items', oldValue: oldItems, newValue: newItems });
      if (addressChanged) changes.push({ field: 'address', oldValue: oldAddress, newValue: address });
      if (oldNotes !== (notes || '')) changes.push({ field: 'notes', oldValue: oldNotes, newValue: notes || '' });
      for (const [field, before, after] of [['subtotal', order.subtotal, subtotal], ['shippingCharge', order.shippingCharge, shippingCharge], ['discount', order.discount, discount], ['total', order.total, total]] as const) {
        if (before !== after) changes.push({ field, oldValue: before, newValue: after });
      }
      if (!changes.length) throw new OrderEditError(400, 'No order changes to save.');

      if (order.paymentStatus === 'paid' || order.paymentMethod === 'cod') {
        const allKeys = new Set([...oldQuantities.keys(), ...newItemsByKey.keys()]);
        const stockMovements = [];
        for (const key of allKeys) {
          const delta = (oldQuantities.get(key) || 0) - (newItemsByKey.get(key)?.qty || 0);
          if (!delta) continue;
          const [productId, variantSku] = key.split('::');
          const product = variantSku
            ? await Product.findOneAndUpdate(
              { _id: productId, variants: { $elemMatch: { sku: variantSku, ...(delta < 0 ? { stock: { $gte: -delta } } : {}) } } },
              { $inc: { 'variants.$.stock': delta } },
              { new: true, session },
            )
            : await Product.findOneAndUpdate(
              { _id: productId, ...(delta < 0 ? { stock: { $gte: -delta } } : {}) },
              { $inc: { stock: delta } },
              { new: true, session },
            );
          if (!product) {
            const label = updatedItems.find(item => itemKey(String(item.product), item.variantSku) === key)?.name || 'an order item';
            throw new OrderEditError(409, `Insufficient stock to update ${label}.`);
          }
          const updatedVariant = variantSku
            ? product.variants.find(candidate => candidate.sku === variantSku)
            : undefined;
          const after = updatedVariant ? updatedVariant.stock : product.stock;
          stockMovements.push({
            product: product._id,
            type: 'adjustment' as const,
            qty: delta,
            before: after - delta,
            after,
            reference: order.orderNumber,
            note: variantSku ? `Order items edited (${variantSku})` : 'Order items edited',
            createdBy: req.user!.sub,
          });
        }
        if (stockMovements.length) await StockMovement.create(stockMovements, { session });
      }

      order.items = updatedItems;
      order.address = address;
      order.notes = notes;
      order.subtotal = subtotal;
      order.shippingCharge = shippingCharge;
      order.discount = discount;
      order.total = total;
      order.editHistory.push({ editedBy: new Types.ObjectId(req.user!.sub), editedAt: new Date(), changes });
      await order.save({ session });
      transactionResult.order = order;
    });

    const updatedOrder = transactionResult.order;
    if (!updatedOrder) throw new Error('The order edit transaction did not return an updated order.');
    await updatedOrder.populate('customer', 'name email mobile');
    await updatedOrder.populate('items.product', 'name slug');
    await updatedOrder.populate('editHistory.editedBy', 'name email');
    await updatedOrder.populate('statusHistory.changedBy', 'name email');
    return res.json(updatedOrder);
  } catch (error) {
    if (error instanceof OrderEditError) return res.status(error.statusCode).json({ error: error.message });
    console.error('Failed to edit order:', error);
    return res.status(500).json({ error: 'Could not save order changes.' });
  } finally {
    if (session) await session.endSession();
  }
});

// ── PUT /:id/collect-cash ──────────────────────────────────────────────────
router.put('/:id/collect-cash', requireAuth, requireRole('super_admin', 'order_manager'), async (req: AuthedRequest, res: Response) => {
  if (!Types.ObjectId.isValid(req.params.id)) return res.status(404).json({ error: 'Order not found.' });
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    if (order.paymentMethod !== 'cod') return res.status(400).json({ error: 'Cash collection is only available for cash-on-delivery orders.' });
    if (['cancelled', 'returned', 'refunded', 'abandoned'].includes(order.status)) return res.status(409).json({ error: 'Cash cannot be collected for this order status.' });
    if (order.paymentStatus !== 'pending') return res.status(409).json({ error: 'This order payment has already been updated.' });

    const updatedOrder = await Order.findOneAndUpdate(
      { _id: order._id, paymentMethod: 'cod', paymentStatus: 'pending', total: order.total, status: { $nin: ['cancelled', 'returned', 'refunded', 'abandoned'] } },
      { $set: { paymentStatus: 'paid' }, $push: { editHistory: { editedBy: new Types.ObjectId(req.user!.sub), editedAt: new Date(), note: `Cash collected: ₹${order.total}`, changes: [{ field: 'paymentStatus', oldValue: 'pending', newValue: 'paid' }] } } },
      { new: true },
    ).populate('customer', 'name email mobile').populate('editHistory.editedBy', 'name email').populate('statusHistory.changedBy', 'name email');
    if (!updatedOrder) return res.status(409).json({ error: 'The order changed while recording cash collection. Refresh and try again.' });
    return res.json(updatedOrder);
  } catch (error) {
    console.error('Failed to record cash collection:', error);
    return res.status(500).json({ error: 'Could not record cash collection.' });
  }
});

// ── POST /:id/recheck-payment — Fetch the latest Razorpay payment status ───
router.post('/:id/recheck-payment', requireAuth, requireRole('super_admin', 'order_manager'), async (req: AuthedRequest, res: Response) => {
  if (!Types.ObjectId.isValid(req.params.id)) return res.status(404).json({ error: 'Order not found.' });

  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    if (order.paymentMethod !== 'razorpay') {
      return res.status(400).json({ error: 'Payment recheck is only available for online payments.' });
    }
    if (!order.razorpayOrderId) {
      return res.status(409).json({ error: 'Razorpay checkout has not started for this order.' });
    }

    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) {
      return res.status(503).json({ error: 'Razorpay is not configured.' });
    }

    const response = await fetch(
      `https://api.razorpay.com/v1/payments?count=100&order_id=${encodeURIComponent(order.razorpayOrderId)}`,
      {
        headers: {
          Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
        },
        signal: AbortSignal.timeout(10000),
      },
    );

    if (!response.ok) {
      const details = await response.json().catch(() => ({})) as { error?: { description?: string } };
      throw new Error(details.error?.description || `Razorpay recheck failed (${response.status}).`);
    }

    const data = await response.json() as {
      items?: Array<{ id: string; status: 'created' | 'authorized' | 'captured' | 'failed' | 'refunded' }>;
    };
    const payments = data.items || [];
    const captured = payments.find(payment => payment.status === 'captured');

    if (captured) {
      const updated = await confirmRazorpayOrder(order._id as Types.ObjectId, captured.id);
      const finalOrder = updated ?? await Order.findById(order._id);
      return res.json(finalOrder);
    }

    const failed = payments.find(payment => payment.status === 'failed');
    if (failed) {
      const updated = await Order.findOneAndUpdate(
        { _id: order._id, paymentMethod: 'razorpay', paymentStatus: 'pending' },
        {
          $set: { paymentStatus: 'failed' },
          $push: {
            statusHistory: {
              status: 'pending',
              at: new Date(),
              note: `Razorpay reported payment failed (${failed.id})`,
            },
          },
        },
        { new: true },
      );
      if (updated) return res.json(updated);
    }

    if (payments.some(payment => payment.status === 'authorized')) {
      return res.json(order);
    }

    return res.json(order);
  } catch (error) {
    console.error('Failed to recheck Razorpay payment:', error);
    return res.status(502).json({
      error: error instanceof Error ? error.message : 'Could not recheck payment status.',
    });
  }
});

// ── PUT /:id/status ────────────────────────────────────────────────────────
router.put('/:id/status', requireAuth, requireRole('super_admin', 'order_manager'), async (req: AuthedRequest, res: Response) => {
  const { status, note, etaMinutes } = req.body;
  const validStatuses = ['pending', 'received', 'confirmed', 'accepted', 'processing', 'packing', 'packed', 'assigned_delivery', 'shipped', 'out_for_delivery', 'delivered', 'completed', 'cancelled', 'returned', 'refunded', 'abandoned'];
  if (!validStatuses.includes(status)) return res.status(400).json({ error: 'Invalid status' });
  if (!Types.ObjectId.isValid(req.params.id)) return res.status(404).json({ error: 'Order not found.' });

  // For out_for_delivery, etaMinutes is required
  if (status === 'out_for_delivery' && (!Number.isFinite(Number(etaMinutes)) || Number(etaMinutes) < 1 || Number(etaMinutes) > 300)) {
    return res.status(400).json({ error: 'ETA (minutes) is required when marking out for delivery.' });
  }

  const existingOrder = await Order.findById(req.params.id);
  if (!existingOrder) return res.status(404).json({ error: 'Not found' });

  // Prevent duplicate status transitions — if the order is already at the
  // requested status (e.g. two admins clicked Accept simultaneously) return
  // a 409 so the second request fails cleanly instead of adding a duplicate log.
  if (existingOrder.status === status) {
    return res.status(409).json({ error: `This order is already marked as "${status.replace(/_/g, ' ')}". Refresh to see the latest status.` });
  }

  const estimatedDeliveryAt = status === 'out_for_delivery'
    ? new Date(Date.now() + Number(etaMinutes) * 60 * 1000)
    : undefined;

  const updatePayload: any = {
    status,
    $push: { statusHistory: { status, at: new Date(), note, changedBy: req.user!.sub } },
  };
  if (estimatedDeliveryAt) {
    updatePayload.estimatedDeliveryAt = estimatedDeliveryAt;
    updatePayload.estimatedDeliveryMinutes = Number(etaMinutes);
  }

  const order = await Order.findByIdAndUpdate(req.params.id, updatePayload, { new: true })
    .populate('customer', 'name email mobile')
    .populate('statusHistory.changedBy', 'name email')
    .populate('editHistory.editedBy', 'name email');
  if (!order) return res.status(404).json({ error: 'Not found' });

  const restockingTarget = ['cancelled', 'returned'].includes(status);
  const wasAlreadyRestocked = ['cancelled', 'returned', 'refunded', 'abandoned'].includes(existingOrder.status);
  if (
    restockingTarget &&
    !wasAlreadyRestocked &&
    (existingOrder.paymentMethod === 'cod' || existingOrder.paymentStatus === 'paid')
  ) {
    for (const item of existingOrder.items) {
      const updated = item.variantSku
        ? await Product.findOneAndUpdate(
          { _id: item.product, variants: { $elemMatch: { sku: item.variantSku } } },
          { $inc: { 'variants.$.stock': item.qty } },
          { new: true },
        )
        : await Product.findByIdAndUpdate(
          item.product,
          { $inc: { stock: item.qty } },
          { new: true },
        );
      if (updated) {
        const updatedVariant = item.variantSku
          ? updated.variants.find(candidate => candidate.sku === item.variantSku)
          : undefined;
        const after = updatedVariant ? updatedVariant.stock : updated.stock;
        await StockMovement.create({
          product: item.product,
          type: 'return',
          qty: item.qty,
          before: after - item.qty,
          after,
          reference: existingOrder.orderNumber,
          note: `Order marked as ${status}`,
          createdBy: req.user!.sub,
        });
      }
    }
  }

  const customer = order.customer as any;
  const customerId = customer?._id?.toString() || order.customer?.toString() || '';

  // Broadcast SSE to customer
  if (customerId) sse.broadcastToCustomer(customerId, 'order_status_update', order);

  // out_for_delivery — push notification to customer with ETA
  if (status === 'out_for_delivery' && customerId) {
    const etaLabel = Number(etaMinutes) >= 60
      ? `${Math.round(Number(etaMinutes) / 60)} hr`
      : `${etaMinutes} min`;
    await runWithTimeout(
      sendCustomerPush(customerId, {
        title: '🛵 Out for Delivery!',
        body: `Your order #${order.orderNumber} is on the way. ETA: ${etaLabel}.`,
        data: { orderId: order._id.toString(), status: 'out_for_delivery' },
      }),
      `Customer push failed for ${order.orderNumber}`,
    );
    if (customer?.mobile) {
      void sendOutForDeliverySms(customer.mobile, order.orderNumber, 'our delivery partner').catch(() => {});
    }
  }

  // completed / delivered — send SMS + full bill email once
  const alreadyCompleted = existingOrder.statusHistory.some(
    entry => entry.status === 'completed' || entry.status === 'delivered',
  );
  if (['completed', 'delivered'].includes(status) && !alreadyCompleted) {
    if (customer?.mobile) void sendOrderDeliveredSms(customer.mobile, order.orderNumber).catch(() => {});
    if (customer?.email) void sendOrderCompletedEmail(customer.email, order).catch(() => {});
  }

  return res.json(order);
});

// ── PUT /:id/cancel — Customer cancel ─────────────────────────────────────
router.put('/:id/cancel', requireAuth, async (req: AuthedRequest, res: Response) => {
  const order = await Order.findById(req.params.id);
  if (!order) return res.status(404).json({ error: 'Not found' });
  if (order.customer.toString() !== req.user!.sub) return res.status(403).json({ error: 'Forbidden' });
  if (!['pending', 'confirmed'].includes(order.status)) return res.status(400).json({ error: 'Cannot cancel at this stage' });
  // Only restore stock if it was actually deducted (COD always deducts; Razorpay only after payment)
  if (order.paymentMethod === 'cod' || order.paymentStatus === 'paid') {
    for (const item of order.items) {
      if (item.variantSku) {
        await Product.findOneAndUpdate(
          { _id: item.product, variants: { $elemMatch: { sku: item.variantSku } } },
          { $inc: { 'variants.$.stock': item.qty } },
        );
      } else {
        await Product.findByIdAndUpdate(item.product, { $inc: { stock: item.qty } });
      }
    }
  }
  order.status = 'cancelled';
  order.statusHistory.push({ status: 'cancelled', at: new Date() });
  await order.save();
  return res.json(order);
});

export default router;

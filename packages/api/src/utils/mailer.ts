import { Resend } from 'resend';

const FROM = process.env.FROM_EMAIL || 'onboarding@resend.dev';
const STORE_NAME = 'Clickit';
const PRIMARY = '#05b966';

const client = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

async function send(to: string, subject: string, html: string) {
  if (!client) { console.log(`[DEV EMAIL] To: ${to} | Subject: ${subject}`); return; }
  try {
    const { error } = await client.emails.send({ from: FROM, to, subject, html });
    if (error) console.error('Resend error', error);
  } catch (err) {
    console.error('Resend error', err);
  }
}

function emailWrapper(content: string) {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${STORE_NAME}</title></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:32px 16px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;">
        <!-- Header -->
        <tr><td style="background:${PRIMARY};border-radius:16px 16px 0 0;padding:28px 36px;text-align:center;">
          <span style="font-size:26px;font-weight:900;color:#fff;letter-spacing:-0.5px;">${STORE_NAME}</span>
        </td></tr>
        <!-- Body -->
        <tr><td style="background:#fff;padding:36px;border-radius:0 0 16px 16px;border:1px solid #e5e7eb;border-top:none;">
          ${content}
        </td></tr>
        <!-- Footer -->
        <tr><td style="padding:20px 0;text-align:center;">
          <p style="margin:0;font-size:12px;color:#9ca3af;">© ${new Date().getFullYear()} ${STORE_NAME} E-Commerce Private Limited. All rights reserved.</p>
          <p style="margin:6px 0 0;font-size:12px;color:#9ca3af;">Balrampur, Uttar Pradesh 271201, India</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function itemRows(items: any[]) {
  return items.map(i => {
    const lineTotal = i.price * i.qty;
    const hasDiscount = i.mrp && i.mrp > i.price;
    return `<tr>
      <td style="padding:12px 0;border-bottom:1px solid #f3f4f6;vertical-align:top;">
        <p style="margin:0;font-size:14px;font-weight:600;color:#111827;">${i.name}</p>
        ${i.sku ? `<p style="margin:2px 0 0;font-size:11px;color:#9ca3af;">SKU: ${i.sku}</p>` : ''}
        ${hasDiscount ? `<p style="margin:2px 0 0;font-size:11px;color:#9ca3af;text-decoration:line-through;">MRP ₹${i.mrp.toLocaleString('en-IN')}</p>` : ''}
      </td>
      <td style="padding:12px 8px;border-bottom:1px solid #f3f4f6;text-align:center;vertical-align:top;">
        <span style="font-size:14px;color:#374151;">×${i.qty}</span>
      </td>
      <td style="padding:12px 0;border-bottom:1px solid #f3f4f6;text-align:right;vertical-align:top;">
        <span style="font-size:14px;font-weight:700;color:#111827;">₹${lineTotal.toLocaleString('en-IN')}</span>
      </td>
    </tr>`;
  }).join('');
}

function billSummary(order: any) {
  const paymentLabel = order.paymentMethod === 'cod' ? 'Cash on Delivery' : 'Online Payment';
  const paymentStatusLabel = order.paymentStatus === 'paid' ? '✅ Paid' : '⏳ Pending';
  return `
    <table width="100%" cellpadding="0" cellspacing="0" style="margin-top:8px;">
      <tr>
        <td style="padding:6px 0;font-size:13px;color:#6b7280;">Subtotal</td>
        <td style="padding:6px 0;font-size:13px;color:#374151;text-align:right;">₹${Number(order.subtotal).toLocaleString('en-IN')}</td>
      </tr>
      <tr>
        <td style="padding:6px 0;font-size:13px;color:#6b7280;">Delivery charge</td>
        <td style="padding:6px 0;font-size:13px;color:#374151;text-align:right;">${order.shippingCharge === 0 ? '<span style="color:#05b966;font-weight:600;">FREE</span>' : `₹${Number(order.shippingCharge).toLocaleString('en-IN')}`}</td>
      </tr>
      ${order.discount > 0 ? `<tr>
        <td style="padding:6px 0;font-size:13px;color:#05b966;">Discount${order.couponCode ? ` (${order.couponCode})` : ''}</td>
        <td style="padding:6px 0;font-size:13px;color:#05b966;text-align:right;font-weight:600;">−₹${Number(order.discount).toLocaleString('en-IN')}</td>
      </tr>` : ''}
      <tr>
        <td colspan="2" style="padding:4px 0;"><div style="border-top:2px solid #f3f4f6;margin:4px 0;"></div></td>
      </tr>
      <tr>
        <td style="padding:8px 0;font-size:16px;font-weight:800;color:#111827;">Total Paid</td>
        <td style="padding:8px 0;font-size:18px;font-weight:900;color:${PRIMARY};text-align:right;">₹${Number(order.total).toLocaleString('en-IN')}</td>
      </tr>
      <tr>
        <td style="padding:4px 0;font-size:12px;color:#9ca3af;">Payment method</td>
        <td style="padding:4px 0;font-size:12px;color:#6b7280;text-align:right;">${paymentLabel} · ${paymentStatusLabel}</td>
      </tr>
    </table>`;
}

// ── OTP ────────────────────────────────────────────────────────────────────
export async function sendOtpEmail(email: string, otp: string) {
  if (!client) { console.log(`[DEV OTP] ${email}: ${otp}`); return; }
  await send(email, `Your ${STORE_NAME} verification code`, emailWrapper(`
    <h2 style="margin:0 0 8px;font-size:22px;font-weight:800;color:#111827;">Verify your account</h2>
    <p style="margin:0 0 28px;font-size:14px;color:#6b7280;">Use the code below to sign in to your ${STORE_NAME} account. It expires in 10 minutes.</p>
    <div style="background:#f9fafb;border:2px dashed #e5e7eb;border-radius:12px;padding:24px;text-align:center;margin-bottom:24px;">
      <span style="font-size:42px;font-weight:900;letter-spacing:12px;color:#111827;">${otp}</span>
    </div>
    <p style="margin:0;font-size:12px;color:#9ca3af;">If you didn't request this, you can safely ignore this email.</p>
  `));
}

// ── Order Confirmation ─────────────────────────────────────────────────────
export async function sendOrderConfirmationEmail(email: string, order: any) {
  const addr = order.address;
  await send(email, `Order confirmed — #${order.orderNumber}`, emailWrapper(`
    <div style="display:inline-block;background:#ecfdf5;color:#065f46;font-size:12px;font-weight:700;padding:4px 12px;border-radius:20px;margin-bottom:20px;text-transform:uppercase;letter-spacing:0.5px;">Order Confirmed</div>
    <h2 style="margin:0 0 6px;font-size:22px;font-weight:800;color:#111827;">Thanks for your order! 🎉</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#6b7280;">We've received your order and will start preparing it shortly.</p>

    <div style="background:#f9fafb;border-radius:12px;padding:16px 20px;margin-bottom:24px;">
      <p style="margin:0;font-size:12px;color:#9ca3af;text-transform:uppercase;letter-spacing:0.5px;font-weight:700;">Order Number</p>
      <p style="margin:4px 0 0;font-size:20px;font-weight:900;color:#111827;font-family:monospace;">#${order.orderNumber}</p>
    </div>

    <h3 style="margin:0 0 12px;font-size:14px;font-weight:700;color:#374151;text-transform:uppercase;letter-spacing:0.5px;">Items Ordered</h3>
    <table width="100%" cellpadding="0" cellspacing="0">
      <thead>
        <tr style="background:#f9fafb;">
          <th style="padding:10px 0;font-size:11px;color:#9ca3af;text-align:left;font-weight:600;text-transform:uppercase;">Item</th>
          <th style="padding:10px 8px;font-size:11px;color:#9ca3af;text-align:center;font-weight:600;text-transform:uppercase;">Qty</th>
          <th style="padding:10px 0;font-size:11px;color:#9ca3af;text-align:right;font-weight:600;text-transform:uppercase;">Amount</th>
        </tr>
      </thead>
      <tbody>${itemRows(order.items)}</tbody>
    </table>

    ${billSummary(order)}

    <div style="margin-top:24px;background:#f9fafb;border-radius:12px;padding:16px 20px;">
      <p style="margin:0 0 6px;font-size:12px;color:#9ca3af;text-transform:uppercase;letter-spacing:0.5px;font-weight:700;">Delivering to</p>
      <p style="margin:0;font-size:14px;font-weight:600;color:#111827;">${addr?.name || ''}</p>
      <p style="margin:2px 0 0;font-size:13px;color:#6b7280;">${addr?.line1}${addr?.line2 ? ', ' + addr.line2 : ''}</p>
      <p style="margin:2px 0 0;font-size:13px;color:#6b7280;">${addr?.city}, ${addr?.state} — ${addr?.pincode}</p>
      ${addr?.phone ? `<p style="margin:2px 0 0;font-size:13px;color:#6b7280;">📞 ${addr.phone}</p>` : ''}
    </div>

    <p style="margin:24px 0 0;font-size:13px;color:#9ca3af;text-align:center;">We'll notify you when your order is out for delivery.</p>
  `));
}

// ── Order Completed (with full bill) ───────────────────────────────────────
export async function sendOrderCompletedEmail(email: string, order: any) {
  const addr = order.address;
  const deliveredAt = order.updatedAt ? new Date(order.updatedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'Today';

  await send(email, `Your order has been delivered — #${order.orderNumber}`, emailWrapper(`
    <div style="display:inline-block;background:#ecfdf5;color:#065f46;font-size:12px;font-weight:700;padding:4px 12px;border-radius:20px;margin-bottom:20px;text-transform:uppercase;letter-spacing:0.5px;">Delivered ✓</div>
    <h2 style="margin:0 0 6px;font-size:22px;font-weight:800;color:#111827;">Your order has been delivered! 🎉</h2>
    <p style="margin:0 0 24px;font-size:14px;color:#6b7280;">Thank you for shopping with ${STORE_NAME}. Here's your complete bill.</p>

    <!-- Order meta -->
    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px;">
      <tr>
        <td style="background:#f9fafb;border-radius:12px;padding:16px 20px;">
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td>
                <p style="margin:0;font-size:11px;color:#9ca3af;text-transform:uppercase;letter-spacing:0.5px;font-weight:700;">Order Number</p>
                <p style="margin:4px 0 0;font-size:16px;font-weight:900;color:#111827;font-family:monospace;">#${order.orderNumber}</p>
              </td>
              <td style="text-align:right;">
                <p style="margin:0;font-size:11px;color:#9ca3af;text-transform:uppercase;letter-spacing:0.5px;font-weight:700;">Delivered On</p>
                <p style="margin:4px 0 0;font-size:13px;font-weight:600;color:#374151;">${deliveredAt}</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>

    <!-- Items -->
    <h3 style="margin:0 0 12px;font-size:14px;font-weight:700;color:#374151;text-transform:uppercase;letter-spacing:0.5px;">Items Delivered</h3>
    <table width="100%" cellpadding="0" cellspacing="0">
      <thead>
        <tr style="background:#f9fafb;">
          <th style="padding:10px 0;font-size:11px;color:#9ca3af;text-align:left;font-weight:600;text-transform:uppercase;">Item</th>
          <th style="padding:10px 8px;font-size:11px;color:#9ca3af;text-align:center;font-weight:600;text-transform:uppercase;">Qty</th>
          <th style="padding:10px 0;font-size:11px;color:#9ca3af;text-align:right;font-weight:600;text-transform:uppercase;">Amount</th>
        </tr>
      </thead>
      <tbody>${itemRows(order.items)}</tbody>
    </table>

    <!-- Bill summary -->
    <div style="background:#f9fafb;border-radius:12px;padding:16px 20px;margin-top:20px;">
      <p style="margin:0 0 12px;font-size:13px;font-weight:700;color:#374151;text-transform:uppercase;letter-spacing:0.5px;">Bill Summary</p>
      ${billSummary(order)}
    </div>

    <!-- Delivery address -->
    <div style="margin-top:20px;border:1px solid #e5e7eb;border-radius:12px;padding:16px 20px;">
      <p style="margin:0 0 8px;font-size:12px;color:#9ca3af;text-transform:uppercase;letter-spacing:0.5px;font-weight:700;">Delivered to</p>
      <p style="margin:0;font-size:14px;font-weight:600;color:#111827;">${addr?.name || ''}</p>
      <p style="margin:2px 0 0;font-size:13px;color:#6b7280;">${addr?.line1}${addr?.line2 ? ', ' + addr.line2 : ''}</p>
      <p style="margin:2px 0 0;font-size:13px;color:#6b7280;">${addr?.city}, ${addr?.state} — ${addr?.pincode}</p>
    </div>

    <!-- CTA -->
    <div style="margin-top:28px;text-align:center;">
      <p style="margin:0 0 16px;font-size:14px;color:#6b7280;">Enjoyed your order? Leave a review!</p>
      <a href="https://clickitltd.in/orders" style="display:inline-block;background:${PRIMARY};color:#fff;font-size:14px;font-weight:700;padding:12px 28px;border-radius:10px;text-decoration:none;">View My Orders</a>
    </div>
  `));
}

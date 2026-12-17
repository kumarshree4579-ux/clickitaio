import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { CmsPage } from './models/cmsPage';
import { CLICKIT_CMS_PAGE_DEFAULTS } from './cmsPageDefaults';

dotenv.config();

const LEGACY_CONTENT: Record<string, string> = {
  about: '<h2>About Ecom Store</h2><p>We are a leading e-commerce platform offering the best products at unbeatable prices. Founded in 2024, we serve thousands of happy customers across India.</p><p>Our mission is to make quality products accessible to everyone.</p>',
  contact: '<h2>Contact Us</h2><p>We\'d love to hear from you!</p><p><strong>Email:</strong> support@ecom.com</p><p><strong>Phone:</strong> +91 98765 43210</p><p><strong>Hours:</strong> Mon–Sat, 9am–6pm IST</p>',
  privacy: '<h2>Privacy Policy</h2><p>Your privacy is important to us. We collect only the information necessary to process your orders and improve your experience.</p><p>We never sell your personal data to third parties.</p>',
  terms: '<h2>Terms & Conditions</h2><p>By using our website, you agree to these terms. All purchases are subject to product availability. Prices may change without notice.</p>',
  refund: '<h2>Refund Policy</h2><p>We offer a 7-day return policy on most items. Products must be unused and in original packaging. Refunds are processed within 5–7 business days.</p>',
  shipping: '<h2>Shipping Policy</h2><p>We offer free shipping on orders above ₹500. Standard delivery takes 3–5 business days. Express delivery available at checkout.</p>',
  faq: '<h2>Frequently Asked Questions</h2><h3>How do I track my order?</h3><p>Go to My Orders in your account to track your order status.</p><h3>Can I cancel my order?</h3><p>Yes, orders can be cancelled before they are shipped.</p><h3>What payment methods do you accept?</h3><p>We accept UPI, cards, net banking, and cash on delivery.</p>',
};

async function migrateCmsPages() {
  if (!process.env.MONGO_URI) {
    throw new Error('Missing required env var: MONGO_URI');
  }

  await mongoose.connect(process.env.MONGO_URI);
  let created = 0;
  let updated = 0;
  let skipped = 0;

  try {
    for (const page of CLICKIT_CMS_PAGE_DEFAULTS) {
      const existing = await CmsPage.findOne({ slug: page.slug });
      if (!existing) {
        await CmsPage.create(page);
        created++;
      } else {
        const updatedContent = existing.content
          .split('tel:+91983913623').join('tel:+917652094002')
          .split('+91 98391 3623').join('+91 76520 94002');
        if (updatedContent !== existing.content) {
          existing.content = updatedContent;
          await existing.save();
          updated++;
        } else if (existing.content === LEGACY_CONTENT[page.slug]) {
          existing.set({
            title: page.title,
            content: page.content,
            metaTitle: page.metaTitle,
            metaDescription: page.metaDescription,
          });
          await existing.save();
          updated++;
        } else {
          skipped++;
        }
      }
    }

    console.log(`CMS pages migrated: ${created} created, ${updated} legacy pages updated, ${skipped} custom pages preserved.`);
  } finally {
    await mongoose.disconnect();
  }
}

migrateCmsPages().catch(error => {
  console.error('CMS page migration failed:', error);
  process.exitCode = 1;
});

API package (TypeScript Express)

Setup (after cloning):

1. cd packages/api
2. npm install express mongoose dotenv jsonwebtoken bcryptjs cloudinary sendgrid-ts (or provider of choice) --save
   and dev deps: typescript ts-node-dev @types/express @types/node @types/mongoose
3. Copy `.env.copy` to `.env` and fill in the required values. Generate strong, unique values for `JWT_SECRET` and `JWT_REFRESH_SECRET`.
4. npm run dev

Frontends (scaffolded):
- apps/web (Next.js customer app) — run: cd apps/web && npm run dev
- apps/admin (Next.js admin app) — run: cd apps/admin && npm run dev

Notes:
- OTP endpoints are scaffolds in src/routes/auth.ts — implement secure OTP generation, storage, and email sending before using in production.
- Cloudinary helper stub at src/utils/cloudinary.ts — replace with real SDK calls.

Clickit CMS content:
- From `packages/api`, set `MONGO_URI` to the intended database, then run `npm run migrate:cms-pages` to create the Clickit policy pages and update only pages that still contain the original generic seed text. Pages already edited in the CMS are preserved.
- Before enabling typo-tolerant product search, run `npm run migrate:product-search-index` from `packages/api` to build the indexed search tokens for existing products. New and edited products maintain these fields automatically.
- Submitted storefront searches are retained for 90 days without customer or IP identifiers. Search terms that look like an email address or contain 10 or more digits are excluded from analytics.
- Do not use `npm run seed` for this update; the full seed command resets store data.

Admin background order alerts:
- From `packages/api`, run `npx web-push generate-vapid-keys`. The command prints a public key and a private key; copy both into the API's `.env` file, not the tracked `.env.copy` template.
- Set `WEB_PUSH_VAPID_PUBLIC_KEY` to the generated public key and `WEB_PUSH_VAPID_PRIVATE_KEY` to the generated private key. Keep the private key secret and do not commit `.env`.
- Set `WEB_PUSH_SUBJECT` to a contact URI, such as `mailto:you@example.com` or `https://your-domain.com`. This identifies the push sender; it does not send email, and no separate provider registration is needed.
- Keep the same key pair after devices subscribe. Rotating it can require devices to enable alerts again.
- In Admin, open Store Settings > Order Alerts and enable alerts on each mobile device. Serve Admin over HTTPS. On iPhone or iPad, install Admin to the Home Screen first.
- Background notification sound and vibration follow browser and device settings; custom Admin alert sounds only play while the dashboard is open.

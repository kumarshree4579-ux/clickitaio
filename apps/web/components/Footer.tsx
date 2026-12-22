'use client';
import Link from 'next/link';

export default function Footer() {
  return (
    <footer className="hidden sm:block bg-gray-950 text-gray-400 mt-auto">
      <div className="max-w-7xl mx-auto px-6 lg:px-8 pt-14 pb-8">

        {/* Top grid */}
        <div className="grid grid-cols-5 gap-10 mb-12">

          {/* Brand col */}
          <div className="col-span-2">
            <Link href="/" className="flex items-center gap-2.5 mb-4 w-fit">
              <img src="/logo.webp" alt="Clickit" style={{ height: '28px', width: 'auto' }}
                onError={(e) => { e.currentTarget.style.display = 'none'; (e.currentTarget.nextSibling as HTMLElement)?.style.removeProperty('display'); }} />
              <span className="text-white font-bold text-lg" style={{ display: 'none' }}>Clickit</span>
            </Link>
            <p className="text-sm leading-relaxed max-w-xs">
              Everyday essentials, delivered with care. Your trusted local e-commerce store.
            </p>
            <address className="not-italic text-xs leading-relaxed mt-4 text-gray-500">
              C/o Fareed Ahmad Khan, Purainia Talab,<br />
              Balrampur, Uttar Pradesh 271201, India
            </address>
            <div className="mt-3 space-y-1">
              <a href="mailto:muazzam05021989@gmail.com" className="block text-xs hover:text-white transition-colors">muazzam05021989@gmail.com</a>
              <a href="tel:+917652094002" className="block text-xs hover:text-white transition-colors">+91 76520 94002</a>
            </div>
          </div>

          {/* Shop */}
          <div>
            <p className="text-white font-semibold text-sm mb-5">Shop</p>
            <div className="space-y-3">
              {[['All Products', '/products'], ['New Arrivals', '/products?newArrival=true'], ['Best Sellers', '/products?bestSeller=true'], ['Categories', '/categories'], ['Cart', '/cart']].map(([l, h]) => (
                <Link key={h} href={h} className="block text-sm hover:text-white transition-colors">{l}</Link>
              ))}
            </div>
          </div>

          {/* Account */}
          <div>
            <p className="text-white font-semibold text-sm mb-5">Account</p>
            <div className="space-y-3">
              {[['My Account', '/account'], ['My Orders', '/orders'], ['Wishlist', '/wishlist'], ['Addresses', '/account/addresses']].map(([l, h]) => (
                <Link key={h} href={h} className="block text-sm hover:text-white transition-colors">{l}</Link>
              ))}
            </div>
          </div>

          {/* Help */}
          <div>
            <p className="text-white font-semibold text-sm mb-5">Help</p>
            <div className="space-y-3">
              {[['About Us', '/pages/about'], ['Contact', '/pages/contact'], ['FAQ', '/pages/faq'], ['Shipping Policy', '/pages/shipping'], ['Returns', '/pages/returns'], ['Refund Policy', '/pages/refund'], ['Privacy Policy', '/pages/privacy'], ['Terms of Service', '/pages/terms']].map(([l, h]) => (
                <Link key={h} href={h} className="block text-sm hover:text-white transition-colors">{l}</Link>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="border-t border-gray-800 pt-6 flex items-center justify-between gap-4 text-xs">
          <p className="text-gray-500">© {new Date().getFullYear()} Clickit E-Commerce Private Limited. All rights reserved.</p>
          <div className="flex items-center gap-5 text-gray-500">
            <span className="flex items-center gap-1.5">
              <svg className="w-3.5 h-3.5 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
              Secure Payments
            </span>
            <span className="flex items-center gap-1.5">
              <svg className="w-3.5 h-3.5 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              Verified Products
            </span>
            <span className="flex items-center gap-1.5">
              <svg className="w-3.5 h-3.5 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
              Made in India
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}

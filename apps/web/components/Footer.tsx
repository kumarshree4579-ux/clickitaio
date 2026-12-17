import Link from 'next/link';

export default function Footer() {
  return (
    <footer className="hidden sm:block bg-gray-900 text-gray-400 mt-auto pb-[calc(5rem+env(safe-area-inset-bottom))] sm:pb-0">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 sm:gap-8 mb-8 sm:mb-10">
          <div className="col-span-2 sm:col-span-1">
            <div className="flex items-center gap-2.5 mb-3">
              <img src="/unnamed.webp" alt="Clickit" className="w-8 h-8 rounded-lg object-contain" />
              <span className="text-white font-bold text-lg">Clickit</span>
            </div>
            <p className="text-sm leading-relaxed">Everyday essentials, delivered with care by Clickit E-Commerce Private Limited.</p>
            <address className="not-italic text-xs leading-relaxed mt-3">
              C/o Fareed Ahmad Khan, Purainia Talab, Balrampur, Uttar Pradesh 271201, India
            </address>
            <a href="mailto:muazzam05021989@gmail.com" className="block text-xs mt-2 hover:text-white">muazzam05021989@gmail.com</a>
            <a href="tel:+917652094002" className="block text-xs mt-1 hover:text-white">+91 76520 94002</a>
          </div>

          <div>
            <p className="text-white font-semibold text-sm mb-4">Shop</p>
            <div className="space-y-2.5">
              {[['All Products', '/products'], ['New Arrivals', '/products?newArrival=true'], ['Best Sellers', '/products?bestSeller=true'], ['Cart', '/cart']].map(([l, h]) => (
                <Link key={h} href={h} className="block text-sm hover:text-white transition-colors">{l}</Link>
              ))}
            </div>
          </div>

          <div>
            <p className="text-white font-semibold text-sm mb-4">Account</p>
            <div className="space-y-2.5">
              {[['My Account', '/account'], ['My Orders', '/orders'], ['Wishlist', '/wishlist'], ['Addresses', '/account/addresses']].map(([l, h]) => (
                <Link key={h} href={h} className="block text-sm hover:text-white transition-colors">{l}</Link>
              ))}
            </div>
          </div>

          <div>
            <p className="text-white font-semibold text-sm mb-4">Help</p>
            <div className="space-y-2.5">
              {[['About Us', '/pages/about'], ['Contact', '/pages/contact'], ['FAQ', '/pages/faq'], ['Shipping', '/pages/shipping'], ['Returns', '/pages/returns'], ['Refund Policy', '/pages/refund'], ['Privacy Policy', '/pages/privacy'], ['Terms', '/pages/terms']].map(([l, h]) => (
                <Link key={h} href={h} className="block text-sm hover:text-white transition-colors">{l}</Link>
              ))}
            </div>
          </div>
        </div>

        <div className="border-t border-gray-800 pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <p>© {new Date().getFullYear()} Clickit E-Commerce Private Limited. All rights reserved.</p>
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5">
              <svg className="w-4 h-4 text-indigo-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
              Secure Payments
            </span>
            <span className="flex items-center gap-1.5">
              <svg className="w-4 h-4 text-indigo-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
              Verified Products
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}

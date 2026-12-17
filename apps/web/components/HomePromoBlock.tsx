import Link from 'next/link';

type Category = {
  _id: string;
  name: string;
  image?: string;
};

type Product = {
  images?: { url: string }[];
};

export type HomePromoVariant = 'essentials' | 'categories' | 'new-arrivals' | 'browse';

type Props = {
  variant: HomePromoVariant;
  categories?: Category[];
  product?: Product;
};

export default function HomePromoBlock({ variant, categories = [], product }: Props) {
  if (variant === 'essentials') {
    return (
      <section className="relative isolate min-h-40 overflow-hidden rounded-3xl bg-gradient-to-br from-primary-dark to-primary p-5 text-white sm:min-h-52 sm:p-8">
        <div className="relative z-10 max-w-[62%] sm:max-w-[55%]">
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/75">From Clickit</p>
          <h2 className="mt-2 text-xl font-extrabold leading-tight sm:text-3xl">Everyday essentials, all in one place</h2>
          <p className="mt-2 text-xs text-white/85 sm:text-sm">Browse groceries and household favorites.</p>
          <Link href="/products" className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-bold text-primary-dark transition-colors hover:bg-primary-light sm:text-sm">
            Explore products
            <span aria-hidden="true">→</span>
          </Link>
        </div>
        {categories[0]?.image ? (
          <div aria-hidden="true" className="absolute inset-y-0 right-0 flex w-[38%] items-center justify-center p-2 sm:p-4">
            <img src={categories[0].image} alt="" className="h-full w-full object-contain object-center" />
          </div>
        ) : (
          <div aria-hidden="true" className="absolute -right-8 -top-10 h-48 w-48 rounded-full border-[24px] border-white/10 sm:h-64 sm:w-64" />
        )}
      </section>
    );
  }

  if (variant === 'categories') {
    const visibleCategories = categories.slice(0, 2);
    if (visibleCategories.length === 0) return null;

    return (
      <section className="grid grid-cols-2 gap-3 sm:gap-4">
        {visibleCategories.map((category, index) => (
          <Link
            key={category._id}
            href={`/products?category=${category._id}`}
            className={`group relative flex min-h-36 items-end overflow-hidden rounded-2xl p-3 text-white shadow-sm sm:min-h-48 sm:p-5 ${index === 0 ? 'bg-emerald-800' : 'bg-slate-800'}`}
          >
            {category.image && (
              <img src={category.image} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-contain object-center p-2 opacity-80 transition-transform duration-300 group-hover:scale-105" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
            <div className="relative z-10">
              <h2 className="text-sm font-bold leading-tight sm:text-lg">{category.name}</h2>
              <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-white/90 sm:text-xs">
                Shop category <span aria-hidden="true">→</span>
              </span>
            </div>
          </Link>
        ))}
      </section>
    );
  }

  if (variant === 'new-arrivals') {
    return (
      <section className="relative isolate min-h-36 overflow-hidden rounded-3xl bg-amber-50 p-5 sm:min-h-48 sm:p-8">
        <div className="relative z-10 max-w-[62%] sm:max-w-[55%]">
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-amber-700">Just added</p>
          <h2 className="mt-2 text-xl font-extrabold leading-tight text-gray-900 sm:text-3xl">Discover something new</h2>
          <p className="mt-2 text-xs text-gray-600 sm:text-sm">Take a look at the latest additions.</p>
          <Link href="/products?newArrival=true" className="mt-4 inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-primary-dark sm:text-sm">
            See new arrivals
            <span aria-hidden="true">→</span>
          </Link>
        </div>
        {product?.images?.[0]?.url && (
          <div aria-hidden="true" className="absolute inset-y-0 right-0 flex w-[38%] items-center justify-center p-2 sm:p-4">
            <img src={product.images[0].url} alt="" className="h-full w-full object-contain object-center" />
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="flex items-center justify-between gap-4 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm sm:p-6">
      <div className="min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-primary">More to explore</p>
        <h2 className="mt-1 text-base font-bold text-gray-900 sm:text-xl">Find your next favorite</h2>
        <p className="mt-1 text-xs text-gray-500 sm:text-sm">Browse the full Clickit collection.</p>
        <Link href="/products" className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-primary hover:text-primary-dark sm:text-sm">
          Browse all products <span aria-hidden="true">→</span>
        </Link>
      </div>
      <div aria-hidden="true" className="flex shrink-0 -space-x-3">
        {categories.slice(0, 3).map((category, index) => (
          <div key={category._id} className={`flex h-12 w-12 items-center justify-center overflow-hidden rounded-full border-2 border-white bg-primary-light text-sm font-bold text-primary sm:h-16 sm:w-16 ${index === 1 ? 'bg-amber-50 text-amber-700' : index === 2 ? 'bg-sky-50 text-sky-700' : ''}`}>
            {category.image ? (
              <img src={category.image} alt="" className="h-full w-full object-contain object-center p-1" />
            ) : category.name.charAt(0)}
          </div>
        ))}
      </div>
    </section>
  );
}

interface PricedProduct {
  sellingPrice: number;
}

export function sortProductsByPrice<T extends PricedProduct>(products: T[], sort?: string): T[] {
  if (sort === 'price_asc') {
    return [...products].sort((a, b) => a.sellingPrice - b.sellingPrice);
  }
  if (sort === 'price_desc') {
    return [...products].sort((a, b) => b.sellingPrice - a.sellingPrice);
  }
  return products;
}

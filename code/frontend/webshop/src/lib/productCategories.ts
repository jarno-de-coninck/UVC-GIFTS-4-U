/** The categories a customer can filter the products on. */
export type Category = 'clothing' | 'drinkware' | 'home' | 'accessories';

/** A category as shown on the filter button. The order is the order of the buttons. */
export const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'clothing', label: 'Clothing' },
  { id: 'drinkware', label: 'Drinkware' },
  { id: 'home', label: 'Home & living' },
  { id: 'accessories', label: 'Accessories' }
];

/** The category of each product of the fixed catalogue (WS-FR001), by SKU. */
const CATEGORY_BY_SKU: Record<string, Category> = {
  'TSH-001': 'clothing',
  'MUG-001': 'drinkware',
  'STF-001': 'home',
  'CSH-001': 'home',
  'DUV-001': 'home',
  'PHC-001': 'accessories'
};

/** The category of a SKU, `undefined` for a SKU that is not in the catalogue. */
export function getCategory(sku: string): Category | undefined {
  return CATEGORY_BY_SKU[sku];
}

/** Keeps the products of one category, or all products for `'all'`. */
export function filterByCategory<T extends { sku: string }>(products: T[], category: Category | 'all'): T[] {
  return category === 'all' ? products : products.filter((product) => getCategory(product.sku) === category);
}

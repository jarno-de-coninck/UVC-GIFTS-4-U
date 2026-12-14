/**
 * Matches the `Product` resource returned by `GET /products` in `products/api-specification.md`.
 */
export interface Product {
  sku: string;
  name: string;
  description: string;
  unit_price: number;
}

const euro = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR' });

/** A price in euros, for example `€24.95`. */
export function formatPrice(price: number): string {
  return euro.format(price);
}

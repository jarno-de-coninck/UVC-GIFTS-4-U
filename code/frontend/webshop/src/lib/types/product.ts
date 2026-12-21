/**
 * Matches the `Product` resource returned by `GET /products` in `products/api-specification.md`.
 */
export interface Product {
  sku: string;
  name: string;
  description: string;
  unit_price: number;
  /** Units available to order, from the last `stock.level_changed` the webshop received. */
  stock_level: number;
  in_stock: boolean;
  /** 6 days when in stock, 14 when it has to be restocked first. */
  expected_delivery_days: number;
}

const euro = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR' });

/** A price in euros, for example `€24.95`. */
export function formatPrice(price: number): string {
  return euro.format(price);
}

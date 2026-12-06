/** A product as returned by `GET /api/webshop/products` (products/api-specification.md). */
export type Product = {
  sku: string;
  name: string;
  description: string;
  unit_price: number;
  stock_level: number;
  in_stock: boolean;
  /** 6 when in stock, longer when out of stock. */
  expected_delivery_days: number;
};

/** Base URL of the API gateway. */
export const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

/** Loads all products with their stock status and expected delivery time. */
export async function fetchProducts(): Promise<Product[]> {
  const response = await fetch(`${API_URL}/api/webshop/products`);
  if (!response.ok) throw new Error(`Could not load the products (${response.status})`);
  return response.json();
}

/** Loads one product, or `null` when the SKU does not exist. */
export async function fetchProduct(sku: string): Promise<Product | null> {
  const response = await fetch(`${API_URL}/api/webshop/products/${encodeURIComponent(sku)}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Could not load the product (${response.status})`);
  return response.json();
}

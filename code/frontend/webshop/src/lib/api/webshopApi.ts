import type { Product } from '../types/product.js';

export const DEFAULT_WEBSHOP_API_BASE = 'http://localhost:3000/api/webshop';

/**
 * Every request asks the API again and never uses the browser cache, so a reload always shows
 * the stock the webshop has now (US-WS-03 AC2): at most 30 seconds behind the warehouse.
 */
const REQUEST_INIT: RequestInit = {
  cache: 'no-store',
  headers: { Accept: 'application/json' }
};

interface ProductListPayload {
  data: Product[];
}

/**
 * Returns the webshop API base URL: `VITE_WEBSHOP_API_URL`, or `VITE_API_URL` (the API gateway)
 * followed by `/api/webshop`, or the gateway on localhost.
 */
export function getWebshopApiBase(configuredBase?: string): string {
  const fromEnv =
    import.meta.env.VITE_WEBSHOP_API_URL ??
    (import.meta.env.VITE_API_URL ? `${import.meta.env.VITE_API_URL.replace(/\/+$/, '')}/api/webshop` : undefined);
  const raw = configuredBase ?? fromEnv ?? DEFAULT_WEBSHOP_API_BASE;
  return raw.replace(/\/+$/, '');
}

/**
 * Fetches the catalogue with the stock level and expected delivery time of every product.
 */
export async function fetchProducts(fetchFn: typeof fetch = fetch, baseUrl?: string): Promise<Product[]> {
  const url = `${getWebshopApiBase(baseUrl)}/products`;
  const response = await fetchFn(url, REQUEST_INIT);

  if (!response.ok) {
    throw new Error(`Webshop API returned ${response.status}`);
  }

  const body = (await response.json()) as ProductListPayload | Product[];
  return Array.isArray(body) ? body : body.data;
}

/**
 * Fetches one product, or `null` when the catalogue has no product with this SKU.
 */
export async function fetchProduct(
  sku: string,
  fetchFn: typeof fetch = fetch,
  baseUrl?: string
): Promise<Product | null> {
  const url = `${getWebshopApiBase(baseUrl)}/products/${encodeURIComponent(sku)}`;
  const response = await fetchFn(url, REQUEST_INIT);

  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`Webshop API returned ${response.status}`);
  }

  return (await response.json()) as Product;
}

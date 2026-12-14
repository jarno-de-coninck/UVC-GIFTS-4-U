import type { Product } from '../types/product.js';

export const DEFAULT_WEBSHOP_API_BASE = 'http://localhost:3000/api/webshop';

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
  const response = await fetchFn(url, {
    headers: { Accept: 'application/json' }
  });

  if (!response.ok) {
    throw new Error(`Webshop API returned ${response.status}`);
  }

  const body = (await response.json()) as ProductListPayload | Product[];
  return Array.isArray(body) ? body : body.data;
}

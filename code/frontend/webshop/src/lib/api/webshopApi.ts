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

/**
 * Uploads a photo or logo and returns its `asset_url`, for the personalisation of a cart item.
 *
 * @throws With the message of the API when the file is refused, for example because it is not an image.
 */
export async function uploadImage(file: File, fetchFn: typeof fetch = fetch, baseUrl?: string): Promise<string> {
  const form = new FormData();
  form.append('file', file);

  // No Content-Type: the browser adds it, with the boundary of the form
  const response = await fetchFn(`${getWebshopApiBase(baseUrl)}/uploads`, { method: 'POST', body: form });
  const body = (await response.json().catch(() => null)) as { asset_url?: string; error?: { message?: string } } | null;

  if (!response.ok || !body?.asset_url) {
    throw new Error(body?.error?.message ?? `Webshop API returned ${response.status}`);
  }
  return body.asset_url;
}

/** The address of an uploaded image. An `asset_url` is a path on the gateway, such as `/api/webshop/uploads/….png`. */
export function getAssetSrc(assetUrl: string, baseUrl?: string): string {
  return assetUrl.replace(/^\/api\/webshop(?=\/)/, () => getWebshopApiBase(baseUrl));
}

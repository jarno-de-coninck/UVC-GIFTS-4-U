import { describe, it, expect, vi } from 'vitest';
import { fetchProduct, fetchProducts, getWebshopApiBase } from '../../src/lib/api/webshopApi.js';
import { catalogue, jsonResponse, mug } from '../fixtures.js';

describe('webshopApi', () => {
  it('defaults to the webshop path on the API gateway', () => {
    expect(getWebshopApiBase()).toBe('http://localhost:3000/api/webshop');
  });

  it('uses a configured base URL without trailing slashes', () => {
    expect(getWebshopApiBase('/api/webshop//')).toBe('/api/webshop');
  });

  it('fetches the catalogue from the products endpoint of the webshop API', async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      jsonResponse({ data: catalogue, page: 1, page_size: 25, total: 6 })
    );

    const products = await fetchProducts(mockFetch as unknown as typeof fetch, '/api/webshop/');

    expect(mockFetch).toHaveBeenCalledWith('/api/webshop/products', {
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    });
    expect(products).toHaveLength(6);
    expect(products[2].sku).toBe('MUG-WHT-330ML-001');
  });

  it('throws when the webshop API responds with an error status', async () => {
    const mockFetch = vi.fn().mockResolvedValue(jsonResponse({}, 503));

    await expect(fetchProducts(mockFetch as unknown as typeof fetch)).rejects.toThrow(
      'Webshop API returned 503'
    );
  });

  it('fetches one product by SKU', async () => {
    const mockFetch = vi.fn().mockResolvedValue(jsonResponse(mug));

    const product = await fetchProduct('MUG-WHT-330ML-001', mockFetch as unknown as typeof fetch, '/api/webshop');

    expect(mockFetch).toHaveBeenCalledWith('/api/webshop/products/MUG-WHT-330ML-001', {
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    });
    expect(product).toEqual(mug);
  });

  it('returns null for a SKU that is not in the catalogue', async () => {
    const mockFetch = vi.fn().mockResolvedValue(jsonResponse({}, 404));

    expect(await fetchProduct('NOPE-999', mockFetch as unknown as typeof fetch)).toBeNull();
  });

  it('throws when fetching one product fails', async () => {
    const mockFetch = vi.fn().mockResolvedValue(jsonResponse({}, 502));

    await expect(fetchProduct('MUG-WHT-330ML-001', mockFetch as unknown as typeof fetch)).rejects.toThrow(
      'Webshop API returned 502'
    );
  });
});

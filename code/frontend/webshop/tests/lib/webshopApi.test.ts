import { describe, it, expect, vi } from 'vitest';
import { fetchProducts, getWebshopApiBase } from '../../src/lib/api/webshopApi.js';
import { catalogue, jsonResponse } from '../fixtures.js';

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
      headers: { Accept: 'application/json' }
    });
    expect(products).toHaveLength(6);
    expect(products[2].sku).toBe('MUG-001');
  });

  it('throws when the webshop API responds with an error status', async () => {
    const mockFetch = vi.fn().mockResolvedValue(jsonResponse({}, 503));

    await expect(fetchProducts(mockFetch as unknown as typeof fetch)).rejects.toThrow(
      'Webshop API returned 503'
    );
  });
});

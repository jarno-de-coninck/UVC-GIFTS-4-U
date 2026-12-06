/**
 * Tests for the API client: the URLs it calls and how it handles errors.
 *
 * @module tests/lib/api
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { API_URL, fetchProduct, fetchProducts, type Product } from '../../src/lib/api';

const mug: Product = {
  sku: 'MUG-001',
  name: 'Mug',
  description: 'A ceramic mug.',
  unit_price: 12.95,
  stock_level: 200,
  in_stock: true,
  expected_delivery_days: 6
};

/** Replaces `fetch` with a fake that answers with the given status and JSON body. */
const mockFetch = (status: number, body: unknown = null) => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fetchProducts', () => {
  it('gets the products from /api/webshop/products on the gateway', async () => {
    const fetchMock = mockFetch(200, [mug]);

    await expect(fetchProducts()).resolves.toEqual([mug]);
    expect(fetchMock).toHaveBeenCalledWith(`${API_URL}/api/webshop/products`);
  });

  it('throws with the status when the gateway answers with an error', async () => {
    mockFetch(502, { error: { code: 'UNAVAILABLE', message: 'webshop-service is unavailable' } });

    await expect(fetchProducts()).rejects.toThrow('Could not load the products (502)');
  });

  it('throws when the gateway cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await expect(fetchProducts()).rejects.toThrow('Failed to fetch');
  });
});

describe('fetchProduct', () => {
  it('gets one product by SKU', async () => {
    const fetchMock = mockFetch(200, mug);

    await expect(fetchProduct('MUG-001')).resolves.toEqual(mug);
    expect(fetchMock).toHaveBeenCalledWith(`${API_URL}/api/webshop/products/MUG-001`);
  });

  it('encodes the SKU in the URL', async () => {
    const fetchMock = mockFetch(404);

    await fetchProduct('a/b c');

    expect(fetchMock).toHaveBeenCalledWith(`${API_URL}/api/webshop/products/a%2Fb%20c`);
  });

  it('returns null when the SKU does not exist', async () => {
    mockFetch(404, { error: { code: 'NOT_FOUND', message: 'Product NOPE-999 does not exist.' } });

    await expect(fetchProduct('NOPE-999')).resolves.toBeNull();
  });

  it('throws with the status on any other error', async () => {
    mockFetch(500);

    await expect(fetchProduct('MUG-001')).rejects.toThrow('Could not load the product (500)');
  });
});

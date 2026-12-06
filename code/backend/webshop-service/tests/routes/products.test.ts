/**
 * Unit tests for the `/products` routes.
 *
 * The product service is replaced by a fake, so these tests only check the HTTP
 * layer: status codes, the response body and the error format.
 *
 * @module tests/routes/products
 */
import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import request from 'supertest';

/** The product the fake service returns. */
const mug = {
  sku: 'MUG-001',
  name: 'Mug',
  description: 'A ceramic mug.',
  unit_price: 12.95,
  stock_level: 200,
  in_stock: true,
  expected_delivery_days: 6,
};
/** Fake product service, standing in for the real one in `services/index.ts`. */
const productService = {
  listProducts: jest.fn(() => [mug]),
  getProduct: jest.fn((sku: string) => (sku === mug.sku ? mug : undefined)),
};
jest.unstable_mockModule('../../src/services/index.js', () => ({ productService, orderService: { placeOrder: jest.fn() } }));

// ESM mocks only apply to modules imported after the mock is registered
const { app } = await import('../../src/app.js');

beforeEach(() => {
  jest.clearAllMocks();
});

/** Tests for `GET /products`. */
describe('GET /products', () => {
  it('responds 200 with the list of products', async () => {
    const res = await request(app).get('/products');

    expect(res.status).toBe(200);
    expect(res.body).toEqual([mug]);
  });
});

/** Tests for `GET /products/:sku`. */
describe('GET /products/:sku', () => {
  it('responds 200 with the product', async () => {
    const res = await request(app).get('/products/MUG-001');

    expect(res.status).toBe(200);
    expect(res.body).toEqual(mug);
    expect(productService.getProduct).toHaveBeenCalledWith('MUG-001');
  });

  it('responds 404 NOT_FOUND in the API error format for an unknown SKU', async () => {
    const res = await request(app).get('/products/NOPE-999');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Product NOPE-999 does not exist.' } });
  });
});

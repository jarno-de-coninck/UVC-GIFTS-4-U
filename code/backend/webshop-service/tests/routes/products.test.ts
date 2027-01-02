/**
 * Unit tests for the `/products` routes.
 *
 * The product service is replaced by a fake, so these tests only check the HTTP layer: that the
 * routes pass the request on to the service and return its result, with the error format of the
 * API specification.
 *
 * @module tests/routes/products
 */
import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import request from 'supertest';
import type { PaginationParams } from '../../src/lib/pagination.js';
import type { Product, ProductList } from '../../src/types/index.js';

/** The product the fake service returns. */
const mug: Product = {
  sku: 'MUG-WHT-330ML-001',
  name: 'Photo mug',
  description: 'A ceramic mug.',
  unit_price: 14.95,
  stock_level: 180,
  in_stock: true,
  expected_delivery_days: 6,
};
/** Fake product service, standing in for the real one in `services/index.ts`. */
const productService = {
  listProducts: jest.fn<(pagination: PaginationParams) => Promise<ProductList>>(),
  getProduct: jest.fn<(sku: string) => Promise<Product>>(),
};
/** The orders router imports this too, so the fake module must export it; these tests never call it. */
const orderService = {};
jest.unstable_mockModule('../../src/services/index.js', () => ({
  orderService,
  productService,
  // Imported by the uploads router; these tests never call it
  uploadService: {},
  UPLOADS_DIR: './data/uploads',
}));

// ESM mocks only apply to modules imported after the mock is registered
const { app } = await import('../../src/app.js');
const { NotFoundError } = await import('../../src/lib/errors.js');

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

/** Tests for `GET /products`. */
describe('GET /products', () => {
  it('returns the page of products of the service', async () => {
    productService.listProducts.mockResolvedValue({ data: [mug], page: 1, page_size: 25, total: 1 });

    const res = await request(app).get('/products');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: [mug], page: 1, page_size: 25, total: 1 });
  });

  it('uses page 1 with 25 products when no page is asked for', async () => {
    productService.listProducts.mockResolvedValue({ data: [], page: 1, page_size: 25, total: 0 });

    await request(app).get('/products');

    expect(productService.listProducts).toHaveBeenCalledWith({ page: 1, pageSize: 25 });
  });

  it('passes page and page_size on to the service', async () => {
    productService.listProducts.mockResolvedValue({ data: [], page: 2, page_size: 3, total: 6 });

    await request(app).get('/products?page=2&page_size=3');

    expect(productService.listProducts).toHaveBeenCalledWith({ page: 2, pageSize: 3 });
  });

  it('responds 400 VALIDATION_FAILED for an invalid page', async () => {
    const res = await request(app).get('/products?page=0');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(productService.listProducts).not.toHaveBeenCalled();
  });

  it('responds 500 INTERNAL_ERROR, without details, when the service fails', async () => {
    productService.listProducts.mockRejectedValue(new Error('database is locked'));

    const res = await request(app).get('/products');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' } });
  });
});

/** Tests for `GET /products/:sku`. */
describe('GET /products/:sku', () => {
  it('returns the product of the service', async () => {
    productService.getProduct.mockResolvedValue(mug);

    const res = await request(app).get('/products/MUG-WHT-330ML-001');

    expect(res.status).toBe(200);
    expect(res.body).toEqual(mug);
    expect(productService.getProduct).toHaveBeenCalledWith('MUG-WHT-330ML-001');
  });

  it('returns the stock fields of the product', async () => {
    productService.getProduct.mockResolvedValue({ ...mug, stock_level: 0, in_stock: false, expected_delivery_days: 14 });

    const res = await request(app).get('/products/MUG-WHT-330ML-001');

    expect(res.body).toMatchObject({ stock_level: 0, in_stock: false, expected_delivery_days: 14 });
  });

  it('responds 404 NOT_FOUND for a SKU that is not in the catalogue', async () => {
    productService.getProduct.mockRejectedValue(new NotFoundError("Product 'NOPE-999' not found."));

    const res = await request(app).get('/products/NOPE-999');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: "Product 'NOPE-999' not found." } });
  });
});
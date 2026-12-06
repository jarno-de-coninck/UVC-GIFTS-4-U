/**
 * Unit tests for {@link ProductService}.
 *
 * Because the repository is injected through the constructor, these tests just
 * pass in a fake one.
 *
 * @module tests/services/ProductService
 */
import { describe, it, expect } from '@jest/globals';
import { ProductService, STANDARD_DELIVERY_DAYS, RESTOCK_LEAD_TIME_DAYS } from '../../src/services/ProductService.js';
import type { ProductRecord, ProductRepository } from '../../src/types/index.js';

/** A catalogue entry for the tests; override what a test cares about. */
const record = (overrides: Partial<ProductRecord> = {}): ProductRecord => ({
  sku: 'MUG-001',
  name: 'Mug',
  description: 'A ceramic mug.',
  unitPrice: 12.95,
  cachedStockLevel: 10,
  stockUpdatedAt: '2026-12-01T00:00:00.000Z',
  ...overrides,
});

/** Fake repository holding the given entries. */
const repositoryWith = (...records: ProductRecord[]): ProductRepository => ({
  findAll: () => records,
  findBySku: (sku) => records.find((entry) => entry.sku === sku),
});

/** Tests for the product the API returns. */
describe('ProductService.getProduct', () => {
  it('renames the fields to the API specification', () => {
    const service = new ProductService(repositoryWith(record()));

    expect(service.getProduct('MUG-001')).toEqual({
      sku: 'MUG-001',
      name: 'Mug',
      description: 'A ceramic mug.',
      unit_price: 12.95,
      stock_level: 10,
      in_stock: true,
      expected_delivery_days: STANDARD_DELIVERY_DAYS,
    });
  });

  it('does not leak internal fields such as stockUpdatedAt', () => {
    const service = new ProductService(repositoryWith(record()));

    expect(service.getProduct('MUG-001')).not.toHaveProperty('stockUpdatedAt');
  });

  it('marks a product with stock as in stock with the standard delivery time of 6 days', () => {
    const service = new ProductService(repositoryWith(record({ cachedStockLevel: 1 })));

    expect(service.getProduct('MUG-001')).toMatchObject({ in_stock: true, expected_delivery_days: 6 });
  });

  it('marks a product without stock as out of stock with a delivery time longer than 6 days', () => {
    const service = new ProductService(repositoryWith(record({ cachedStockLevel: 0 })));

    const product = service.getProduct('MUG-001');

    expect(product).toMatchObject({ in_stock: false, stock_level: 0 });
    expect(product?.expected_delivery_days).toBe(STANDARD_DELIVERY_DAYS + RESTOCK_LEAD_TIME_DAYS);
    expect(product?.expected_delivery_days).toBeGreaterThan(6);
  });

  it('returns undefined for an unknown SKU', () => {
    const service = new ProductService(repositoryWith(record()));

    expect(service.getProduct('NOPE-999')).toBeUndefined();
  });
});

/** Tests for the product list. */
describe('ProductService.listProducts', () => {
  it('returns every product of the repository, in order', () => {
    const service = new ProductService(repositoryWith(record({ sku: 'A-1' }), record({ sku: 'B-2', cachedStockLevel: 0 })));

    const products = service.listProducts();

    expect(products.map((product) => product.sku)).toEqual(['A-1', 'B-2']);
    expect(products.map((product) => product.in_stock)).toEqual([true, false]);
  });

  it('returns an empty list for an empty catalogue', () => {
    const service = new ProductService(repositoryWith());

    expect(service.listProducts()).toEqual([]);
  });
});

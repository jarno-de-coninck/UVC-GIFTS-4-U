/**
 * Unit tests for {@link InMemoryProductRepository}.
 *
 * @module tests/lib/InMemoryProductRepository
 */
import { describe, it, expect } from '@jest/globals';
import { InMemoryProductRepository, SEED_PRODUCTS } from '../../src/lib/InMemoryProductRepository.js';

/** Tests for the seed catalogue. */
describe('SEED_PRODUCTS', () => {
  it('contains the six GIFTS-4-U products', () => {
    expect(SEED_PRODUCTS.map((product) => product.sku)).toEqual([
      'TSH-001',
      'MUG-001',
      'PHC-001',
      'CSH-001',
      'DUV-001',
      'STF-001',
    ]);
  });

  it('gives every product a name, a positive price and a stock level that is not negative', () => {
    for (const product of SEED_PRODUCTS) {
      expect(product.name).not.toBe('');
      expect(product.unitPrice).toBeGreaterThan(0);
      expect(product.cachedStockLevel).toBeGreaterThanOrEqual(0);
    }
  });
});

/** Tests for reading the catalogue. */
describe('InMemoryProductRepository', () => {
  it('returns all products from findAll', () => {
    const repository = new InMemoryProductRepository();

    expect(repository.findAll()).toHaveLength(6);
  });

  it('finds a product by SKU', () => {
    const repository = new InMemoryProductRepository();

    expect(repository.findBySku('MUG-001')).toMatchObject({ sku: 'MUG-001', name: 'Mug' });
  });

  it('returns undefined for an unknown SKU', () => {
    const repository = new InMemoryProductRepository();

    expect(repository.findBySku('NOPE-999')).toBeUndefined();
  });

  it('starts from the seed it is given', () => {
    const seed = [{ sku: 'X-1', name: 'X', description: '', unitPrice: 1, cachedStockLevel: 0, stockUpdatedAt: '2026-12-01T00:00:00.000Z' }];
    const repository = new InMemoryProductRepository(seed);

    expect(repository.findAll()).toEqual(seed);
  });

  it('does not let a caller change the stored catalogue', () => {
    const repository = new InMemoryProductRepository();

    repository.findAll()[0].cachedStockLevel = -1;
    const found = repository.findBySku('TSH-001');
    if (found) found.name = 'Changed';

    expect(repository.findBySku('TSH-001')).toMatchObject({ name: 'T-shirt', cachedStockLevel: 540 });
  });
});

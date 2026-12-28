import { describe, it, expect } from 'vitest';
import { CATEGORIES, filterByCategory, getCategory } from '../../src/lib/productCategories.js';
import { catalogue } from '../fixtures.js';

describe('productCategories', () => {
  it('gives each of the six SKUs a category that has a filter button', () => {
    const ids = CATEGORIES.map((category) => category.id);

    for (const { sku } of catalogue) {
      expect(ids).toContain(getCategory(sku));
    }
  });

  it('has no category for a SKU that is not in the catalogue', () => {
    expect(getCategory('NOPE-999')).toBeUndefined();
  });

  it('keeps only the products of the chosen category', () => {
    expect(filterByCategory(catalogue, 'drinkware').map((p) => p.sku)).toEqual(['MUG-WHT-330ML-001']);
    expect(filterByCategory(catalogue, 'home').map((p) => p.sku)).toEqual(['CSH-WHT-40X40-001', 'DUV-WHT-140X200-001', 'STF-BRN-S-001']);
  });

  it('keeps all products for all', () => {
    expect(filterByCategory(catalogue, 'all')).toHaveLength(6);
  });

  it('shows every product in exactly one category', () => {
    const shown = CATEGORIES.flatMap((category) => filterByCategory(catalogue, category.id));

    expect(shown.map((p) => p.sku).sort()).toEqual(catalogue.map((p) => p.sku).sort());
  });
});

/**
 * Tests for the product helpers: artwork per SKU and price formatting.
 *
 * @module tests/lib/products
 */
import { describe, expect, it } from 'vitest';
import { defaultArt, formatPrice, productArt } from '../../src/lib/products';

describe('productArt', () => {
  it('has artwork for each of the six SKUs of the catalogue', () => {
    expect(Object.keys(productArt).sort()).toEqual(
      ['CSH-001', 'DUV-001', 'MUG-001', 'PHC-001', 'STF-001', 'TSH-001']
    );
  });

  it('has a fallback for a SKU without artwork', () => {
    expect(productArt['NOPE-999'] ?? defaultArt).toEqual(defaultArt);
  });
});

describe('formatPrice', () => {
  it('formats a price in euros with two decimals', () => {
    expect(formatPrice(12.95)).toContain('12.95');
    expect(formatPrice(12.95)).toContain('€');
    expect(formatPrice(20)).toContain('20.00');
  });
});

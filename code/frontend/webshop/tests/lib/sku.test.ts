import { describe, it, expect } from 'vitest';
import { anyVariantInStock, colourLabel, getVariants, onePerProduct, parseSku, sizeLabel } from '../../src/lib/sku.js';
import { catalogue, otherVariants } from '../fixtures.js';

describe('sku', () => {
  it('reads the product, colour and size from a SKU', () => {
    expect(parseSku('MUG-WHT-330ML-001')).toEqual({ type: 'MUG', colour: 'WHT', size: '330ML' });
    expect(parseSku('DUV-GRY-200X220-001')).toEqual({ type: 'DUV', colour: 'GRY', size: '200X220' });
  });

  it.each(['MUG-001', 'NOPE-999', ''])('does not read %j, which has no colour and size', (sku) => {
    expect(parseSku(sku)).toBeNull();
  });

  it('has readable names for the codes, and shows an unknown code as it is', () => {
    expect(colourLabel('WHT')).toBe('White');
    expect(sizeLabel('IP15')).toBe('iPhone 15');
    expect(colourLabel('PNK')).toBe('PNK');
    expect(sizeLabel('XXL')).toBe('XXL');
  });

  it('gives the colours and sizes of one product, sizes from small to large', () => {
    const variants = getVariants([...otherVariants, ...catalogue], 'TSH-BLK-M-001');

    expect(variants.map((p) => p.sku)).toEqual([
      'TSH-WHT-S-001',
      'TSH-WHT-M-001',
      'TSH-WHT-L-001',
      'TSH-WHT-XL-001',
      'TSH-BLK-S-001',
      'TSH-BLK-M-001',
      'TSH-BLK-L-001',
      'TSH-BLK-XL-001'
    ]);
  });

  it('keeps one SKU per product, its first colour and size', () => {
    const products = onePerProduct([...otherVariants, ...catalogue]);

    expect(products).toHaveLength(6);
    expect(products.map((p) => p.sku)).toContain('TSH-WHT-S-001');
    expect(products.map((p) => p.sku)).toContain('MUG-WHT-330ML-001');
  });

  describe('anyVariantInStock', () => {
    it('is true when only another colour or size is in stock', () => {
      const mugs = [
        { sku: 'MUG-WHT-330ML-001', in_stock: false },
        { sku: 'MUG-BLK-330ML-001', in_stock: true }
      ];

      expect(anyVariantInStock(mugs, 'MUG-WHT-330ML-001')).toBe(true);
    });

    it('is false when no colour or size is in stock, also when another product is', () => {
      const products = [
        { sku: 'MUG-WHT-330ML-001', in_stock: false },
        { sku: 'MUG-BLK-330ML-001', in_stock: false },
        { sku: 'TSH-WHT-S-001', in_stock: true }
      ];

      expect(anyVariantInStock(products, 'MUG-WHT-330ML-001')).toBe(false);
    });

    it('only counts the SKU itself when it has no colour and size', () => {
      const products = [
        { sku: 'MUG-001', in_stock: true },
        { sku: 'TSH-001', in_stock: false }
      ];

      expect(anyVariantInStock(products, 'MUG-001')).toBe(true);
      expect(anyVariantInStock(products, 'TSH-001')).toBe(false);
    });
  });
});

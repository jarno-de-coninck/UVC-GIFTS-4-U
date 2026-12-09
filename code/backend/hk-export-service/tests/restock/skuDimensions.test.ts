/**
 * Tests for the weight and volume per SKU and {@link parcelFor} (US-HK-04 AC2).
 *
 * @module tests/restock/skuDimensions
 */
import { describe, it, expect } from '@jest/globals';
import { SKU_DIMENSIONS, parcelFor } from '../../src/restock/skuDimensions.js';

describe('SKU_DIMENSIONS', () => {
  it('has a weight and volume for all 24 SKUs of the fixed list', () => {
    expect(Object.keys(SKU_DIMENSIONS)).toHaveLength(24);
  });

  it('only has SKUs in the TYPE-COLOUR-SIZE-NUMBER format', () => {
    for (const sku of Object.keys(SKU_DIMENSIONS)) {
      expect(sku).toMatch(/^(TSH|MUG|PHC|CSH|DUV|STF)-[A-Z]{3}-[A-Z0-9]+-\d{3}$/);
    }
  });

  it('only has positive weights and volumes', () => {
    for (const unit of Object.values(SKU_DIMENSIONS)) {
      expect(unit.weightKg).toBeGreaterThan(0);
      expect(unit.volumeCm3).toBeGreaterThan(0);
    }
  });
});

describe('parcelFor', () => {
  it('multiplies the unit weight and volume by the quantity', () => {
    expect(parcelFor('MUG-WHT-330ML-001', 50)).toEqual({ weight_kg: 17.5, volume_cm3: 60000 });
  });

  it('rounds the weight to grams', () => {
    // 0.15 × 7 is 1.0499999999999998 in floating point
    expect(parcelFor('TSH-WHT-S-001', 7)).toEqual({ weight_kg: 1.05, volume_cm3: 10500 });
  });

  it('throws for a SKU that is not in the fixed list', () => {
    expect(() => parcelFor('UNKNOWN-SKU', 1)).toThrow('No weight and volume known for SKU UNKNOWN-SKU');
  });
});

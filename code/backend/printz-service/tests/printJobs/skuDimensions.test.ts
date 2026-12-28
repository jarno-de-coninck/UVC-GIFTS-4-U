/**
 * Tests for the weight and volume per SKU and the parcel of a print job (US-PZ-02 AC3).
 *
 * @module tests/printJobs/skuDimensions
 */
import { describe, it, expect } from '@jest/globals';
import { parcelFor, SKU_DIMENSIONS } from '../../src/printJobs/skuDimensions.js';

describe('SKU_DIMENSIONS', () => {
  it('knows all 24 SKUs of the fixed list', () => {
    expect(Object.keys(SKU_DIMENSIONS)).toHaveLength(24);
  });

  it('gives every SKU a positive weight and volume, as the event contract requires', () => {
    for (const { weightKg, volumeCm3 } of Object.values(SKU_DIMENSIONS)) {
      expect(weightKg).toBeGreaterThan(0);
      expect(volumeCm3).toBeGreaterThan(0);
    }
  });
});

describe('parcelFor', () => {
  it('multiplies the unit weight and volume by the quantity', () => {
    expect(parcelFor([{ sku: 'MUG-WHT-330ML-001', quantity: 2 }])).toEqual({ weight_kg: 0.7, volume_cm3: 2400 });
  });

  it('adds up all items of the job, rounded to grams', () => {
    const items = [
      { sku: 'MUG-WHT-330ML-001', quantity: 2 },
      { sku: 'TSH-BLK-M-001', quantity: 1 },
    ];

    expect(parcelFor(items)).toEqual({ weight_kg: 0.87, volume_cm3: 4100 });
  });

  it('throws for a SKU that is not in the fixed list', () => {
    expect(() => parcelFor([{ sku: 'UNKNOWN-SKU', quantity: 1 }])).toThrow('No weight and volume known for SKU UNKNOWN-SKU');
  });
});

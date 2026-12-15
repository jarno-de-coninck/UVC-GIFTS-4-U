import { describe, it, expect } from '@jest/globals';
import { parcelForItems } from '../../src/services/skuDimensions.js';

describe('parcelForItems', () => {
  it('sums weight and volume for known SKUs and rounds weight to grams', () => {
    const parcel = parcelForItems([
      { sku: 'MUG-WHT-330ML-001', quantity: 3 },
      { sku: 'TSH-WHT-M-001', quantity: 2 },
    ]);

    expect(parcel).toEqual({
      weight_kg: 1.39,
      volume_cm3: 7000,
    });
  });

  it('uses default unit dimensions when an unmapped SKU is passed', () => {
    const parcel = parcelForItems([{ sku: 'UNKNOWN-SKU', quantity: 2 }]);

    expect(parcel).toEqual({
      weight_kg: 0.6,
      volume_cm3: 3000,
    });
  });
});

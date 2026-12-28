/**
 * Weight and volume of one packed item per SKU, for the parcel of a print job
 * that is ready to ship (US-PZ-02 AC3).
 *
 * The SKUs are the fixed list of the API Message Design
 * (products/api-message-design.md#skus). The documents fix no weights or
 * volumes, so these are the same estimates as HK Export's
 * `src/restock/skuDimensions.ts`: one item weighs the same at every partner.
 *
 * @module printJobs/skuDimensions
 */

/** Weight in kg and volume in cm³ of one packed item. */
interface UnitDimensions {
  weightKg: number;
  volumeCm3: number;
}

export const SKU_DIMENSIONS: Readonly<Record<string, UnitDimensions>> = {
  'TSH-WHT-S-001': { weightKg: 0.15, volumeCm3: 1500 },
  'TSH-WHT-M-001': { weightKg: 0.17, volumeCm3: 1700 },
  'TSH-WHT-L-001': { weightKg: 0.19, volumeCm3: 1900 },
  'TSH-WHT-XL-001': { weightKg: 0.21, volumeCm3: 2100 },
  'TSH-BLK-S-001': { weightKg: 0.15, volumeCm3: 1500 },
  'TSH-BLK-M-001': { weightKg: 0.17, volumeCm3: 1700 },
  'TSH-BLK-L-001': { weightKg: 0.19, volumeCm3: 1900 },
  'TSH-BLK-XL-001': { weightKg: 0.21, volumeCm3: 2100 },
  'MUG-WHT-330ML-001': { weightKg: 0.35, volumeCm3: 1200 },
  'MUG-BLK-330ML-001': { weightKg: 0.35, volumeCm3: 1200 },
  'PHC-BLK-IP15-001': { weightKg: 0.04, volumeCm3: 250 },
  'PHC-BLK-SGS24-001': { weightKg: 0.045, volumeCm3: 270 },
  'PHC-CLR-IP15-001': { weightKg: 0.04, volumeCm3: 250 },
  'PHC-CLR-SGS24-001': { weightKg: 0.045, volumeCm3: 270 },
  'CSH-WHT-40X40-001': { weightKg: 0.4, volumeCm3: 6000 },
  'CSH-WHT-50X50-001': { weightKg: 0.6, volumeCm3: 9000 },
  'CSH-GRY-40X40-001': { weightKg: 0.4, volumeCm3: 6000 },
  'CSH-GRY-50X50-001': { weightKg: 0.6, volumeCm3: 9000 },
  'DUV-WHT-140X200-001': { weightKg: 1, volumeCm3: 8000 },
  'DUV-WHT-200X220-001': { weightKg: 1.6, volumeCm3: 12000 },
  'DUV-GRY-140X200-001': { weightKg: 1, volumeCm3: 8000 },
  'DUV-GRY-200X220-001': { weightKg: 1.6, volumeCm3: 12000 },
  'STF-BRN-S-001': { weightKg: 0.25, volumeCm3: 4000 },
  'STF-BRN-M-001': { weightKg: 0.45, volumeCm3: 8000 },
};

/** A parcel as the events send it: its total weight and volume. */
export type Parcel = { weight_kg: number; volume_cm3: number };

/**
 * The parcel of a print job: the weight and volume of all its items together,
 * as the whole job is shipped to the customer in one parcel.
 *
 * The weight is rounded to grams, because adding up decimals gives values
 * like `0.8699999999999999`.
 *
 * @param items - The SKU and quantity of every item of the job.
 * @throws When a SKU is not in the fixed list.
 */
export function parcelFor(items: readonly { sku: string; quantity: number }[]): Parcel {
  let weightKg = 0;
  let volumeCm3 = 0;
  for (const { sku, quantity } of items) {
    const unit = SKU_DIMENSIONS[sku];
    if (!unit) throw new Error(`No weight and volume known for SKU ${sku}`);
    weightKg += unit.weightKg * quantity;
    volumeCm3 += unit.volumeCm3 * quantity;
  }

  return { weight_kg: Math.round(weightKg * 1000) / 1000, volume_cm3: volumeCm3 };
}

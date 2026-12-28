export interface Address {
  street: string;
  postal_code: string;
  city: string;
  country: string;
}

export interface Parcel {
  weight_kg: number;
  volume_cm3: number;
}

interface UnitDimensions {
  weightKg: number;
  volumeCm3: number;
}

export const WAREHOUSE_ADDRESS: Readonly<Address> = {
  street: 'Industrieweg 1',
  postal_code: '4301 AA',
  city: 'Zierikzee',
  country: 'NL',
};

export const PRINTZ_ADDRESS: Readonly<Address> = {
  street: 'Drukkerijweg 8',
  postal_code: '4332 AA',
  city: 'Middelburg',
  country: 'NL',
};

const DEFAULT_UNIT_DIMENSIONS: UnitDimensions = {
  weightKg: 0.3,
  volumeCm3: 1500,
};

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

export function parcelForItems(items: ReadonlyArray<{ sku: string; quantity: number }>): Parcel {
  let totalWeightKg = 0;
  let totalVolumeCm3 = 0;

  for (const item of items) {
    const unit = SKU_DIMENSIONS[item.sku] ?? DEFAULT_UNIT_DIMENSIONS;
    totalWeightKg += unit.weightKg * item.quantity;
    totalVolumeCm3 += unit.volumeCm3 * item.quantity;
  }

  return {
    weight_kg: Math.round(totalWeightKg * 1000) / 1000,
    volume_cm3: Math.round(totalVolumeCm3),
  };
}

import type { Product } from '../src/lib/types/product.js';

/** A product, as `GET /products` returns it. */
export const mug: Product = {
  sku: 'MUG-WHT-330ML-001',
  name: 'Photo mug',
  description: 'A ceramic mug with your own photo or text.',
  unit_price: 14.95,
  stock_level: 180,
  in_stock: true,
  expected_delivery_days: 6
};

/** One SKU of each of the six products. */
export const catalogue: Product[] = [
  { ...mug, sku: 'CSH-WHT-40X40-001', name: 'Cushion', unit_price: 27.95 },
  { ...mug, sku: 'DUV-WHT-140X200-001', name: 'Duvet cover', unit_price: 49.95 },
  mug,
  { ...mug, sku: 'PHC-BLK-IP15-001', name: 'Phone cover', unit_price: 19.95 },
  { ...mug, sku: 'STF-BRN-S-001', name: 'Stuffed animal', unit_price: 29.95 },
  { ...mug, sku: 'TSH-WHT-M-001', name: 'Custom T-shirt', unit_price: 24.95 }
];

/** The other colours and sizes of the T-shirt and the mug, sorted by SKU like the API. */
export const otherVariants: Product[] = [
  { ...mug, sku: 'MUG-BLK-330ML-001' },
  ...['BLK-L', 'BLK-M', 'BLK-S', 'BLK-XL', 'WHT-L', 'WHT-S', 'WHT-XL'].map((variant) => ({
    ...mug,
    sku: `TSH-${variant}-001`,
    name: 'Custom T-shirt',
    unit_price: 24.95
  }))
];

/** A fetch response with this JSON body. */
export function jsonResponse(body: unknown, status = 200): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

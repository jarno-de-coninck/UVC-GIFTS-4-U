/**
 * Reads the product, colour and size from a SKU: `TYPE-COLOUR-SIZE-NUMBER`, for example `MUG-WHT-330ML-001`.
 * The codes are those of the fixed SKU list in `products/api-message-design.md` (WS-FR001).
 */

/** The colours by code, in the order in which the customer sees them. */
const COLOURS: Record<string, string> = {
  WHT: 'White',
  BLK: 'Black',
  CLR: 'Clear',
  GRY: 'Grey',
  BRN: 'Brown'
};

/** The sizes by code, in the order in which the customer sees them. */
const SIZES: Record<string, string> = {
  S: 'S',
  M: 'M',
  L: 'L',
  XL: 'XL',
  '330ML': '330 ml',
  IP15: 'iPhone 15',
  SGS24: 'Samsung Galaxy S24',
  '40X40': '40 x 40 cm',
  '50X50': '50 x 50 cm',
  '140X200': '140 x 200 cm',
  '200X220': '200 x 220 cm'
};

export interface SkuParts {
  /** Code of the product, the same for all its colours and sizes, for example `MUG`. */
  type: string;
  colour: string;
  size: string;
}

/** The parts of a SKU, `null` when it does not have the format of the SKU list. */
export function parseSku(sku: string): SkuParts | null {
  const match = /^([A-Z]{3})-([A-Z]{3})-([A-Z0-9]+)-\d{3}$/.exec(sku);
  return match ? { type: match[1], colour: match[2], size: match[3] } : null;
}

/** The name of a colour code, or the code itself when it is unknown. */
export const colourLabel = (code: string): string => COLOURS[code] ?? code;

/** The name of a size code, or the code itself when it is unknown. */
export const sizeLabel = (code: string): string => SIZES[code] ?? code;

/** Position of a code in its list. Unknown codes come last. */
function position(codes: Record<string, string>, code: string): number {
  const index = Object.keys(codes).indexOf(code);
  return index === -1 ? Infinity : index;
}

/** Sorts SKUs of one product by colour, then by size (S before M, unlike the alphabet). */
function compareSkus(a: SkuParts, b: SkuParts): number {
  if (a.colour !== b.colour) return position(COLOURS, a.colour) < position(COLOURS, b.colour) ? -1 : 1;
  if (a.size !== b.size) return position(SIZES, a.size) < position(SIZES, b.size) ? -1 : 1;
  return 0;
}

/** Every colour and size of the product with this SKU, in the order in which the customer sees them. */
export function getVariants<T extends { sku: string }>(products: T[], sku: string): T[] {
  const type = parseSku(sku)?.type;
  if (!type) return [];

  return products
    .filter((product) => parseSku(product.sku)?.type === type)
    .sort((a, b) => compareSkus(parseSku(a.sku)!, parseSku(b.sku)!));
}

/**
 * Whether any colour or size of the product with this SKU is in stock, for its card in the overview.
 * A SKU without colour and size only counts itself.
 */
export function anyVariantInStock<T extends { sku: string; in_stock: boolean }>(products: T[], sku: string): boolean {
  const variants = getVariants(products, sku);
  const candidates = variants.length > 0 ? variants : products.filter((product) => product.sku === sku);
  return candidates.some((product) => product.in_stock);
}

/** One SKU per product, its first colour and size, so the overview has one card per product. */
export function onePerProduct<T extends { sku: string }>(products: T[]): T[] {
  return products.filter((product) => !parseSku(product.sku) || getVariants(products, product.sku)[0] === product);
}

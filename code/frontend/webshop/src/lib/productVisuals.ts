import { parseSku } from './sku.js';

/** How a product is pictured until there are product photos: a Material icon on a coloured tile. */
export interface ProductVisual {
  /** Name of a Google Material Icon. */
  icon: string;
  /** Tailwind background class of the tile, from the colours in `app.css`. */
  tile: string;
}

/** The tile of each product, by the type in its SKU. Matches the tiles in the high fidelity prototype. */
const VISUALS: Record<string, ProductVisual> = {
  TSH: { icon: 'checkroom', tile: 'bg-yellow' },
  MUG: { icon: 'local_cafe', tile: 'bg-blue' },
  STF: { icon: 'toys', tile: 'bg-magenta' },
  CSH: { icon: 'weekend', tile: 'bg-white' },
  PHC: { icon: 'smartphone', tile: 'bg-yellow' },
  DUV: { icon: 'bed', tile: 'bg-blue' },
};

const FALLBACK: ProductVisual = { icon: 'redeem', tile: 'bg-white' };

/** Returns the tile for a SKU, a gift icon for a SKU without one. */
export function getProductVisual(sku: string): ProductVisual {
  return VISUALS[parseSku(sku)?.type ?? ''] ?? FALLBACK;
}

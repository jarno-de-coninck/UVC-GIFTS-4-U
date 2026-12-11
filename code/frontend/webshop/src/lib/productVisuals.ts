/** How a product is pictured until there are product photos: a Material icon on a coloured tile. */
export interface ProductVisual {
  /** Name of a Google Material Icon. */
  icon: string;
  /** Tailwind background class of the tile, from the colours in `app.css`. */
  tile: string;
}

/** The tile of the product with this SKU. Matches the tiles in the high fidelity prototype. */
const VISUALS: Record<string, ProductVisual> = {
  'TSH-001': { icon: 'checkroom', tile: 'bg-yellow' },
  'MUG-001': { icon: 'local_cafe', tile: 'bg-blue' },
  'STF-001': { icon: 'toys', tile: 'bg-magenta' },
  'CSH-001': { icon: 'weekend', tile: 'bg-white' },
  'PHC-001': { icon: 'smartphone', tile: 'bg-yellow' },
  'DUV-001': { icon: 'bed', tile: 'bg-blue' },
};

const FALLBACK: ProductVisual = { icon: 'redeem', tile: 'bg-white' };

/** Returns the tile for a SKU, a gift icon for a SKU without one. */
export function getProductVisual(sku: string): ProductVisual {
  return VISUALS[sku] ?? FALLBACK;
}

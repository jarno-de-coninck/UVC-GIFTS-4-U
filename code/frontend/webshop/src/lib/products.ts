/** How a product is drawn: the API has no images yet, so each SKU gets an icon and an accent colour. */
export const productArt: Record<string, { icon: string; accent: string }> = {
  'TSH-001': { icon: 'checkroom', accent: 'yellow' },
  'MUG-001': { icon: 'local_cafe', accent: 'blue' },
  'STF-001': { icon: 'toys', accent: 'magenta' },
  'CSH-001': { icon: 'weekend', accent: 'neutral' },
  'PHC-001': { icon: 'smartphone', accent: 'yellow' },
  'DUV-001': { icon: 'bed', accent: 'blue' }
};

/** Art for an unknown SKU. */
export const defaultArt = { icon: 'redeem', accent: 'neutral' };

export const formatPrice = (price: number) =>
  new Intl.NumberFormat('en-NL', { style: 'currency', currency: 'EUR' }).format(price);

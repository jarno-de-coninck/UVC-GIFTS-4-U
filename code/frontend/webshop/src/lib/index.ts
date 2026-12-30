export type { Product } from './types/product.js';
export { formatPrice } from './types/product.js';
export { CATEGORIES, filterByCategory, getCategory, type Category } from './productCategories.js';
export { anyVariantInStock, getVariants, onePerProduct, parseSku, type SkuParts } from './sku.js';
export { getProductVisual, type ProductVisual } from './productVisuals.js';
export { DEFAULT_WEBSHOP_API_BASE, fetchProduct, fetchProducts, getWebshopApiBase } from './api/webshopApi.js';

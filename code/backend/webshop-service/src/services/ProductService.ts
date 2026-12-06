/**
 * Business logic for the product catalogue.
 *
 * @module services/ProductService
 */
import type { Product, ProductRecord, ProductRepository } from '../types/index.js';

/** Standard delivery time in days, for a product that is in stock (WS-FR009). */
export const STANDARD_DELIVERY_DAYS = 6;

/**
 * Extra days when a product is out of stock: the default lead time of a restock
 * order at Hong Kong Novelty Goods is 2 weeks (products/erd.md).
 */
export const RESTOCK_LEAD_TIME_DAYS = 14;

/**
 * Turns catalogue entries into the products the API returns.
 *
 * The repository is injected through the constructor (dependency injection),
 * so tests can pass in a fake one.
 *
 * @example
 * const service = new ProductService(new InMemoryProductRepository());
 * service.getProduct('MUG-001'); // { sku: 'MUG-001', in_stock: true, expected_delivery_days: 6, ... }
 */
export class ProductService {
  /** @param repository - Where the catalogue is read from. */
  constructor(private readonly repository: ProductRepository) {}

  /** All products with their stock status and expected delivery time. */
  listProducts(): Product[] {
    return this.repository.findAll().map(toProduct);
  }

  /**
   * One product.
   *
   * @param sku - The product's SKU, e.g. `MUG-001`.
   * @returns The product, or `undefined` when the SKU does not exist.
   */
  getProduct(sku: string): Product | undefined {
    const record = this.repository.findBySku(sku);
    return record ? toProduct(record) : undefined;
  }
}

/** Adds `in_stock` and `expected_delivery_days` and renames the fields to the API's `snake_case`. */
function toProduct(record: ProductRecord): Product {
  const inStock = record.cachedStockLevel > 0;
  return {
    sku: record.sku,
    name: record.name,
    description: record.description,
    unit_price: record.unitPrice,
    stock_level: record.cachedStockLevel,
    in_stock: inStock,
    expected_delivery_days: inStock ? STANDARD_DELIVERY_DAYS : STANDARD_DELIVERY_DAYS + RESTOCK_LEAD_TIME_DAYS,
  };
}

/**
 * In-memory implementation of {@link ProductRepository}.
 *
 * The six products of the GIFTS-4-U catalogue, with their stock copied from the
 * warehouse seed (`warehouse-service/prisma/seed.ts`). The catalogue is kept in
 * memory until the webshop gets its own database (TR002); the service only
 * knows the {@link ProductRepository} interface, so swapping it later does not
 * touch the service or the routes.
 *
 * @module lib/InMemoryProductRepository
 */
import type { ProductRecord, ProductRepository } from '../types/index.js';

/** When the seed stock was copied: the moment this module is loaded. */
const SEEDED_AT = new Date().toISOString();

/**
 * The catalogue the webshop starts with.
 *
 * Prices are placeholders: no price list exists in the project documents yet.
 */
export const SEED_PRODUCTS: readonly ProductRecord[] = [
  { sku: 'TSH-001', name: 'T-shirt', description: 'A cotton T-shirt, ready to print.', unitPrice: 24.95, cachedStockLevel: 540 },
  { sku: 'MUG-001', name: 'Mug', description: 'A ceramic mug, ready to print.', unitPrice: 12.95, cachedStockLevel: 200 },
  { sku: 'PHC-001', name: 'Phone cover', description: 'A phone cover, ready to print.', unitPrice: 14.95, cachedStockLevel: 180 },
  { sku: 'CSH-001', name: 'Cushion', description: 'A soft cushion, ready to print.', unitPrice: 29.95, cachedStockLevel: 310 },
  { sku: 'DUV-001', name: 'Duvet cover', description: 'A duvet cover, ready to print.', unitPrice: 59.95, cachedStockLevel: 190 },
  { sku: 'STF-001', name: 'Stuffed animal', description: 'A stuffed animal, ready to print.', unitPrice: 19.95, cachedStockLevel: 120 },
].map((product) => ({ ...product, stockUpdatedAt: SEEDED_AT }));

/**
 * Keeps the catalogue in a `Map`, so it is lost when the service restarts.
 *
 * @example
 * const repository = new InMemoryProductRepository();
 * repository.findBySku('MUG-001')?.name; // 'Mug'
 */
export class InMemoryProductRepository implements ProductRepository {
  private readonly products: Map<string, ProductRecord>;

  /** @param seed - The catalogue to start with; defaults to the six GIFTS-4-U products. */
  constructor(seed: readonly ProductRecord[] = SEED_PRODUCTS) {
    // Copy every record, so a caller can never change the seed by accident
    this.products = new Map(seed.map((product) => [product.sku, { ...product }]));
  }

  findAll(): ProductRecord[] {
    return [...this.products.values()].map((product) => ({ ...product }));
  }

  findBySku(sku: string): ProductRecord | undefined {
    const product = this.products.get(sku);
    return product ? { ...product } : undefined;
  }
}

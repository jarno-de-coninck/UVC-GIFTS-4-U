/**
 * Business logic for the product catalogue.
 *
 * @module services/ProductService
 */
import type { PrismaClient } from '../generated/prisma/client.js';
import { DELIVERY_DAYS_IN_STOCK, DELIVERY_DAYS_OUT_OF_STOCK } from '../lib/delivery.js';
import { NotFoundError } from '../lib/errors.js';
import type { PaginationParams } from '../lib/pagination.js';
import type { Product, ProductList } from '../types/index.js';

/** The columns of a product row that the API needs. `unitPrice` is a Prisma Decimal. */
interface ProductRow {
  sku: string;
  name: string;
  description: string;
  unitPrice: { toNumber(): number };
  cachedStockLevel: number;
}

/** Translates a database row into the Product resource of the API (snake_case). */
function toProduct(row: ProductRow): Product {
  const inStock = row.cachedStockLevel > 0;

  return {
    sku: row.sku,
    name: row.name,
    description: row.description,
    unit_price: row.unitPrice.toNumber(),
    stock_level: row.cachedStockLevel,
    in_stock: inStock,
    expected_delivery_days: inStock ? DELIVERY_DAYS_IN_STOCK : DELIVERY_DAYS_OUT_OF_STOCK,
  };
}

/**
 * Reads the catalogue, one product per SKU, from the webshop's own database (WS-TR002).
 * The database is injected so tests can use their own test database.
 */
export class ProductService {
  /** @param db - Prisma client of the webshop database. */
  constructor(private readonly db: PrismaClient) {}

  /**
   * One page of the catalogue, sorted by SKU like the warehouse's inventory.
   *
   * @param pagination - Page and page size from the query string.
   */
  async listProducts({ page, pageSize }: PaginationParams): Promise<ProductList> {
    const [rows, total] = await Promise.all([
      this.db.product.findMany({ orderBy: { sku: 'asc' }, skip: (page - 1) * pageSize, take: pageSize }),
      this.db.product.count(),
    ]);

    return { data: rows.map(toProduct), page, page_size: pageSize, total };
  }

  /**
   * One product.
   *
   * @param sku - The SKU of the product, for example `MUG-WHT-330ML-001`.
   * @throws {NotFoundError} When the catalogue has no product with this SKU.
   */
  async getProduct(sku: string): Promise<Product> {
    const row = await this.db.product.findUnique({ where: { sku } });
    if (!row) throw new NotFoundError(`Product '${sku}' not found.`);

    return toProduct(row);
  }
}

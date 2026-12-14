/**
 * Reading the last known stock per SKU for the REST API.
 *
 * @module services/StockService
 */
import { prisma } from '../lib/prisma.js';
import type { StockSnapshot } from '../generated/prisma/client.js';
import type { Page, Pagination, StockItem } from '../types/index.js';

/** Maps a database row to the StockItem resource of the API spec, in snake_case. */
const toStockItem = (snapshot: StockSnapshot): StockItem => ({
  sku: snapshot.sku,
  product_name: snapshot.productName,
  current_stock: snapshot.currentStock,
  reorder_point: snapshot.reorderPoint,
  // Worked out on every request, so the mark disappears as soon as the stock rises again
  is_stock_risk: snapshot.currentStock < snapshot.reorderPoint,
});

/** Reads the stock snapshots and returns them as API resources. */
export class StockService {
  /**
   * One page of the stock per SKU, sorted by SKU so every page stays the same.
   *
   * @param pagination - Which page, and how many SKUs per page.
   */
  async listStock({ page, pageSize }: Pagination): Promise<Page<StockItem>> {
    // One transaction, so the page and the total come from the same moment
    const [snapshots, total] = await prisma.$transaction([
      prisma.stockSnapshot.findMany({ orderBy: { sku: 'asc' }, skip: (page - 1) * pageSize, take: pageSize }),
      prisma.stockSnapshot.count(),
    ]);
    return { data: snapshots.map(toStockItem), page, page_size: pageSize, total };
  }
}

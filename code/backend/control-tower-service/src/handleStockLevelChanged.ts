/**
 * Handles the `stock.level_changed` event from the warehouse.
 *
 * @module handleStockLevelChanged
 */
import type { StockLevelChanged } from './events.js';
import { prisma } from './lib/prisma.js';

/**
 * Creates or updates the stock snapshot of the SKU in the event.
 *
 * @param stock - The data of the event.
 * @param occurredAt - When the stock changed.
 */
export async function handleStockLevelChanged(stock: StockLevelChanged, occurredAt: Date): Promise<void> {
  const data = {
    productName: stock.product_name,
    currentStock: stock.quantity_available,
    reorderPoint: stock.reorder_point,
    lastUpdatedAt: occurredAt,
  };
  // upsert: the first event about a SKU creates its row, every later one updates it
  await prisma.stockSnapshot.upsert({ where: { sku: stock.sku }, create: { sku: stock.sku, ...data }, update: data });
}

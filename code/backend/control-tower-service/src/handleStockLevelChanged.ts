/**
 * Handles the `stock.level_changed` event from the warehouse.
 *
 * @module handleStockLevelChanged
 */
import type { StockLevelChanged } from './events.js';
import { prisma } from './lib/prisma.js';

/**
 * Creates the stock snapshot of the SKU in the event, or updates it when the event is newer than the snapshot.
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
  // Only forward: messages can arrive late (products/api-message-design.md, Reliability)
  const { count } = await prisma.stockSnapshot.updateMany({
    where: { sku: stock.sku, lastUpdatedAt: { lt: occurredAt } },
    data,
  });
  // Nothing updated: a new SKU (create it) or an older event (keep the newer stock level)
  if (count === 0) {
    await prisma.stockSnapshot.upsert({ where: { sku: stock.sku }, create: { sku: stock.sku, ...data }, update: {} });
  }
}

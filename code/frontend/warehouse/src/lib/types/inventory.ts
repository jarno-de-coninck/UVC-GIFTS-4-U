export type StockStatus = 'ok' | 'low' | 'out';

export interface InventoryItem {
  sku: string;
  name: string;
  quantity: number;
  reserved: number;
  reorderPoint: number;
}

/**
 * Returns the number of unreserved units available to allocate.
 */
export function getAvailableQuantity(item: Pick<InventoryItem, 'quantity' | 'reserved'>): number {
  return Math.max(0, item.quantity - item.reserved);
}

/**
 * Derives the display status for a SKU based on available stock vs. reorder point.
 */
export function getStockStatus(item: Pick<InventoryItem, 'quantity' | 'reserved' | 'reorderPoint'>): StockStatus {
  const available = getAvailableQuantity(item);
  if (available === 0) {
    return 'out';
  }
  if (available < item.reorderPoint) {
    return 'low';
  }
  return 'ok';
}

export type StockStatus = 'ok' | 'low' | 'out';

/**
 * Matches the `InventoryItem` resource returned by `GET /inventory`
 * in `products/api-specification.md`.
 */
export interface InventoryItem {
  sku: string;
  product_name: string;
  quantity_on_hand: number;
  quantity_reserved: number;
  quantity_available: number;
  reorder_point: number;
  is_below_reorder_point: boolean;
}

/**
 * Derives the display badge status from the API's availability and reorder flag.
 */
export function getStockStatus(
  item: Pick<InventoryItem, 'quantity_available' | 'is_below_reorder_point'>
): StockStatus {
  if (item.quantity_available <= 0) {
    return 'out';
  }
  if (item.is_below_reorder_point) {
    return 'low';
  }
  return 'ok';
}

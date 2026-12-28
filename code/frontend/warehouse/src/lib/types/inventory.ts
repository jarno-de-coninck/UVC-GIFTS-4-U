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

export type StockMovementType =
  | 'ORDER_RESERVATION'
  | 'PHYSICAL_STORE_RESTOCK'
  | 'RESTOCK_RECEIPT'
  | 'RETURN_RECEIPT'
  | 'ADJUSTMENT';

export interface StockMovement {
  movement_id: string;
  sku: string;
  movement_type: StockMovementType;
  quantity_delta: number;
  reference_id: string;
  reason: string;
  created_at: string;
}

export interface SeasonalThreshold {
  threshold_id: string;
  sku: string;
  label: string;
  min_stock_level: number;
  batch_size: number;
  start_date: string;
  end_date: string;
}

export interface SeasonalThresholdInput {
  sku: string;
  label: string;
  min_stock_level: number;
  batch_size: number;
  start_date: string;
  end_date: string;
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

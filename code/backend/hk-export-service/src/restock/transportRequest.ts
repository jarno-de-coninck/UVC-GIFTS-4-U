/**
 * The DHL transport request HK sends when it dispatches a restock order
 * (US-HK-04 AC2).
 *
 * @module restock/transportRequest
 */
import { randomUUID } from 'node:crypto';
import { RoutingKey } from '../messaging/topology.js';
import { parcelFor } from './skuDimensions.js';

/** Where DHL picks up restock orders: Hong Kong Novelty Goods. */
export const HK_ADDRESS = { street: '12 Nathan Road', postal_code: '999077', city: 'Hong Kong', country: 'HK' } as const;

/** Where DHL delivers restock orders: the GIFTS-4-U warehouse. */
export const WAREHOUSE_ADDRESS = { street: 'Industrieweg 1', postal_code: '4301 AA', city: 'Zierikzee', country: 'NL' } as const;

/**
 * Builds the `transport.requested` command for a dispatched restock order,
 * from HK to the warehouse.
 *
 * The parcel is based on the dispatched quantity, not the ordered one, and
 * DHL may pick it up right away, so the pickup date is the dispatch time.
 *
 * @param restockOrderId - The dispatched restock order.
 * @param sku - The SKU of the order.
 * @param quantityDispatched - How many items HK sends.
 * @param dispatchedAt - When HK dispatched the order.
 * @throws When the SKU is not in the fixed list, see {@link parcelFor}.
 */
export function transportRequestedEvent(restockOrderId: string, sku: string, quantityDispatched: number, dispatchedAt: Date) {
  return {
    event_id: randomUUID(),
    event_type: RoutingKey.TRANSPORT_REQUESTED,
    event_version: 1,
    occurred_at: dispatchedAt.toISOString(),
    producer: 'HK_EXPORT',
    correlation_id: restockOrderId,
    data: {
      request_id: randomUUID(),
      leg: 'SUPPLIER_TO_WAREHOUSE',
      reference_type: 'RESTOCK_ORDER',
      reference_id: restockOrderId,
      origin: HK_ADDRESS,
      destination: WAREHOUSE_ADDRESS,
      parcel: parcelFor(sku, quantityDispatched),
      is_priority: false,
      requested_pickup_date: dispatchedAt.toISOString(),
    },
  } as const;
}

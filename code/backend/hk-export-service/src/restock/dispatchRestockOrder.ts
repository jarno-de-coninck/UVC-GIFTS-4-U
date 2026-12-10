/**
 * Dispatches a restock order (US-HK-04 AC1, AC2 and AC3).
 *
 * @module restock/dispatchRestockOrder
 */
import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '../generated/prisma/client.js';
import { RoutingKey } from '../messaging/topology.js';
import type { RestockOrderWithExceptions } from './restockOrderResource.js';
import { transportRequestedEvent } from './transportRequest.js';

/** What happened to a dispatch, so the caller can answer each case differently. */
export type DispatchResult =
  | { outcome: 'NOT_FOUND' }
  | { outcome: 'ALREADY_DISPATCHED' }
  | { outcome: 'DISPATCHED'; order: RestockOrderWithExceptions };

/**
 * Marks a restock order as `DISPATCHED` with the dispatched quantity and
 * time, and writes a `restock.dispatched` event and a `transport.requested`
 * command for DHL to the outbox.
 *
 * All three are written in one transaction, so there is never a dispatched
 * order without its events or the other way around. The outbox relay
 * publishes the events later. This covers a full dispatch; the event always
 * has `is_partial: false`.
 *
 * An order that is already fully `DISPATCHED` is refused and nothing is
 * written (US-HK-04 AC3).
 *
 * @param db - Prisma client of the HK database.
 * @param restockOrderId - The restock order to dispatch.
 * @param quantityDispatched - How many items HK sends.
 * @returns `DISPATCHED` with the order and its exceptions, `NOT_FOUND` or `ALREADY_DISPATCHED`.
 * @throws When the SKU of the order is not in the fixed list; nothing is saved then.
 */
export async function dispatchRestockOrder(
  db: PrismaClient,
  restockOrderId: string,
  quantityDispatched: number,
): Promise<DispatchResult> {
  const order = await db.supplierRestockOrder.findUnique({ where: { restockOrderId } });
  if (!order) return { outcome: 'NOT_FOUND' };
  if (order.status === 'DISPATCHED') return { outcome: 'ALREADY_DISPATCHED' };

  const dispatchedAt = new Date();
  const dispatched = {
    event_id: randomUUID(),
    event_type: RoutingKey.RESTOCK_DISPATCHED,
    event_version: 1,
    occurred_at: dispatchedAt.toISOString(),
    producer: 'HK_EXPORT',
    correlation_id: restockOrderId,
    data: {
      restock_order_id: restockOrderId,
      sku: order.sku,
      quantity_ordered: order.quantityOrdered,
      quantity_dispatched: quantityDispatched,
      is_partial: false,
      dispatched_at: dispatchedAt.toISOString(),
    },
  } as const;
  const transport = transportRequestedEvent(restockOrderId, order.sku, quantityDispatched, dispatchedAt);

  const [updated] = await db.$transaction([
    db.supplierRestockOrder.update({
      where: { restockOrderId },
      data: { status: 'DISPATCHED', quantityDispatched, dispatchedAt },
      include: { dispatchExceptions: true },
    }),
    db.outboxEvent.create({
      data: {
        eventId: dispatched.event_id,
        eventType: dispatched.event_type,
        correlationId: dispatched.correlation_id,
        payload: JSON.stringify(dispatched),
        createdAt: dispatchedAt,
      },
    }),
    db.outboxEvent.create({
      data: {
        eventId: transport.event_id,
        eventType: transport.event_type,
        correlationId: transport.correlation_id,
        payload: JSON.stringify(transport),
        createdAt: dispatchedAt,
      },
    }),
  ]);

  console.log(`Restock order ${restockOrderId} dispatched (${quantityDispatched} × ${order.sku})`);
  return { outcome: 'DISPATCHED', order: updated };
}

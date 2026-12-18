/**
 * Dispatches a restock order, fully or partly (US-HK-04 and US-HK-05).
 *
 * @module restock/dispatchRestockOrder
 */
import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '../generated/prisma/client.js';
import { notifyRestockOrdersChanged } from '../lib/live.js';
import { RoutingKey } from '../messaging/topology.js';
import type { RestockOrderWithExceptions } from './restockOrderResource.js';
import { transportRequestedEvent } from './transportRequest.js';

/** What happened to a dispatch, so the caller can answer each case differently. */
export type DispatchResult =
  | { outcome: 'NOT_FOUND' }
  | { outcome: 'ALREADY_DISPATCHED' }
  /** More than is still open; `open` is how many items may still be sent. */
  | { outcome: 'TOO_MANY'; open: number }
  | { outcome: 'DISPATCHED'; order: RestockOrderWithExceptions };

/**
 * Dispatches (part of) a restock order: adds the dispatched quantity to the
 * order, and writes a `restock.dispatched` event and a `transport.requested`
 * command for DHL to the outbox.
 *
 * All three are written in one transaction, so there is never a dispatched
 * order without its events or the other way around. The outbox relay
 * publishes the events later.
 *
 * When less is sent than is still open, the order becomes
 * `PARTIALLY_DISPATCHED` and the event has `is_partial: true` (US-HK-05) and
 * `problem_dimension: QUANTITY` (US-HK-08 AC3); the
 * rest can be dispatched later. When the rest is sent, the order becomes
 * `DISPATCHED`. The order keeps the total dispatched so far, while both
 * messages describe only this shipment.
 *
 * An order that is already fully `DISPATCHED` is refused, and so is a
 * quantity higher than what is still open, so in total never more than
 * ordered is sent (US-HK-04 AC3, US-HK-05 AC4). Nothing is written then.
 * After a dispatch, every open table hears that the status changed (US-HK-06 AC2).
 *
 * @param db - Prisma client of the HK database.
 * @param restockOrderId - The restock order to dispatch.
 * @param quantityDispatched - How many items HK sends in this shipment: a whole number of at least 1, checked by the caller.
 * @returns `DISPATCHED` with the order and its exceptions, `NOT_FOUND`, `ALREADY_DISPATCHED` or `TOO_MANY`.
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

  const open = order.quantityOrdered - order.quantityDispatched;
  if (quantityDispatched > open) return { outcome: 'TOO_MANY', open };

  const totalDispatched = order.quantityDispatched + quantityDispatched;
  const isPartial = totalDispatched < order.quantityOrdered;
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
      is_partial: isPartial,
      dispatched_at: dispatchedAt.toISOString(),
      // A partial delivery is a quantity problem (US-HK-08 AC3); a full dispatch has no problem
      ...(isPartial && { problem_dimension: 'QUANTITY' }),
    },
  } as const;
  const transport = transportRequestedEvent(restockOrderId, order.sku, quantityDispatched, dispatchedAt);

  const [updated] = await db.$transaction([
    db.supplierRestockOrder.update({
      where: { restockOrderId },
      data: {
        status: isPartial ? 'PARTIALLY_DISPATCHED' : 'DISPATCHED',
        quantityDispatched: totalDispatched,
        dispatchedAt,
      },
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
        // 1 ms after restock.dispatched: the relay sorts on createdAt only, so this fixes which one goes first
        createdAt: new Date(dispatchedAt.getTime() + 1),
      },
    }),
  ]);

  console.log(
    `Restock order ${restockOrderId} ${isPartial ? 'partially dispatched' : 'dispatched'} (${quantityDispatched} × ${order.sku}, ${totalDispatched} of ${order.quantityOrdered} in total)`,
  );
  notifyRestockOrdersChanged();
  return { outcome: 'DISPATCHED', order: updated };
}

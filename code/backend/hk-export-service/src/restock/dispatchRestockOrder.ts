/**
 * Dispatches a restock order (US-HK-04 AC1).
 *
 * @module restock/dispatchRestockOrder
 */
import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '../generated/prisma/client.js';
import { RoutingKey } from '../messaging/topology.js';
import type { RestockOrderWithExceptions } from './restockOrderResource.js';

/**
 * Marks a restock order as `DISPATCHED` with the dispatched quantity and
 * time, and writes a `restock.dispatched` event to the outbox.
 *
 * Both are written in one transaction, so there is never a dispatched order
 * without its event or the other way around. The outbox relay publishes the
 * event later. This covers a full dispatch; the event always has
 * `is_partial: false`.
 *
 * @param db - Prisma client of the HK database.
 * @param restockOrderId - The restock order to dispatch.
 * @param quantityDispatched - How many items HK sends.
 * @returns The dispatched order with its exceptions, or `null` when the order does not exist.
 */
export async function dispatchRestockOrder(
  db: PrismaClient,
  restockOrderId: string,
  quantityDispatched: number,
): Promise<RestockOrderWithExceptions | null> {
  const order = await db.supplierRestockOrder.findUnique({ where: { restockOrderId } });
  if (!order) return null;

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
  ]);

  console.log(`Restock order ${restockOrderId} dispatched (${quantityDispatched} × ${order.sku})`);
  return updated;
}

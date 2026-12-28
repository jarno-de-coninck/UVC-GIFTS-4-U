/**
 * Saves a dispatch delay of a restock order (US-HK-07 AC1, AC2 and AC3).
 *
 * @module restock/delayRestockOrder
 */
import { randomUUID } from 'node:crypto';
import type { PrismaClient, ProblemDimension } from '../generated/prisma/client.js';
import { notifyRestockOrdersChanged } from '../lib/live.js';
import { RoutingKey } from '../messaging/topology.js';
import { revisedDeliveryDate } from './deliveryDate.js';
import type { RestockOrderWithExceptions } from './restockOrderResource.js';

/** The delay the HK employee submits. */
export interface DispatchDelay {
  reason: string;
  problemDimension: ProblemDimension;
  delayDays: number;
}

/** What happened to a delay, so the caller can answer each case differently. */
export type DelayResult =
  | { outcome: 'NOT_FOUND' }
  | { outcome: 'ALREADY_DISPATCHED' }
  | { outcome: 'DELAYED'; order: RestockOrderWithExceptions };

/**
 * Saves a `DISPATCH_DELAY` exception with the reason and the revised
 * delivery date, moves the order's expected delivery date to that date, and
 * writes a `restock.delayed` event to the outbox.
 *
 * All three are written in one transaction, so there is never a delay
 * without its event or the other way around. The revised date is the
 * current expected delivery date + `delayDays`. Afterwards every open table
 * hears that the expected delivery date changed (US-HK-06 AC2).
 *
 * An order that is already fully `DISPATCHED` has left HK, so it can't be
 * delayed any more; nothing is written then (US-HK-07 AC3).
 *
 * The order is read and checked inside the same transaction as the writes,
 * so a dispatch or another delay that finishes at the same moment can't
 * slip in between: the check and the new date always use the latest order.
 *
 * @param db - Prisma client of the HK database.
 * @param restockOrderId - The restock order that is delayed.
 * @param delay - The reason, problem dimension and number of days of at least 1, checked by the caller.
 * @returns `DELAYED` with the order and all its exceptions, `NOT_FOUND` or `ALREADY_DISPATCHED`.
 */
export async function delayRestockOrder(db: PrismaClient, restockOrderId: string, delay: DispatchDelay): Promise<DelayResult> {
  // An interactive transaction, so the check below can stop the writes
  const result = await db.$transaction(async (tx): Promise<DelayResult> => {
    const order = await tx.supplierRestockOrder.findUnique({ where: { restockOrderId } });
    if (!order) return { outcome: 'NOT_FOUND' };
    if (order.status === 'DISPATCHED') return { outcome: 'ALREADY_DISPATCHED' };

    const revisedDate = revisedDeliveryDate(order.expectedDeliveryDate, delay.delayDays);
    const delayedAt = new Date();
    const delayed = {
      event_id: randomUUID(),
      event_type: RoutingKey.RESTOCK_DELAYED,
      event_version: 1,
      occurred_at: delayedAt.toISOString(),
      producer: 'HK_EXPORT',
      correlation_id: restockOrderId,
      data: {
        restock_order_id: restockOrderId,
        sku: order.sku,
        exception: {
          exception_type: 'DISPATCH_DELAY',
          problem_dimension: delay.problemDimension,
          reason: delay.reason,
          revised_date: revisedDate.toISOString(),
        },
      },
    } as const;

    // The exception is created before the update, so the updated order includes it
    await tx.dispatchException.create({
      data: {
        restockOrderId,
        exceptionType: 'DISPATCH_DELAY',
        problemDimension: delay.problemDimension,
        reason: delay.reason,
        revisedDeliveryDate: revisedDate,
        createdAt: delayedAt,
      },
    });
    const updated = await tx.supplierRestockOrder.update({
      where: { restockOrderId },
      data: { expectedDeliveryDate: revisedDate },
      include: { dispatchExceptions: true },
    });
    await tx.outboxEvent.create({
      data: {
        eventId: delayed.event_id,
        eventType: delayed.event_type,
        correlationId: delayed.correlation_id,
        payload: JSON.stringify(delayed),
        createdAt: delayedAt,
      },
    });
    return { outcome: 'DELAYED', order: updated };
  });

  if (result.outcome === 'DELAYED') {
    const { expectedDeliveryDate } = result.order;
    console.log(
      `Restock order ${restockOrderId} delayed by ${delay.delayDays} days to ${expectedDeliveryDate.toISOString()} (${delay.problemDimension}: ${delay.reason})`,
    );
    notifyRestockOrdersChanged();
  }
  return result;
}

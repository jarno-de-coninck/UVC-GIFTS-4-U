import { randomUUID } from 'node:crypto';
import {
  MovementType,
  ReservationStatus,
  type PrismaClient,
} from '../generated/prisma/client.js';
import { prisma } from '../lib/prisma.js';
import { enqueueOutboxEvent } from '../messaging/OutboxRelay.js';
import type { ReturnResolvedEvent } from '../messaging/returnSchemas.js';
import type { WarehouseEvent } from '../messaging/schemas.js';
import { RoutingKey } from '../messaging/topology.js';

export type ReturnReceivedEventPayload = Extract<
  WarehouseEvent,
  { event_type: 'return.received' }
>;

export type ProcessReturnResult =
  | { status: 'IGNORED' }
  | { status: 'DUPLICATE' }
  | { status: 'PROCESSED'; restocked: boolean; event: ReturnReceivedEventPayload };

function hasReturnOrCausation(payload: string, eventId: string, returnId: string): boolean {
  try {
    const parsed = JSON.parse(payload) as {
      causation_id?: unknown;
      data?: { return_id?: unknown };
    };
    return parsed.causation_id === eventId || parsed.data?.return_id === returnId;
  } catch {
    return false;
  }
}

export async function processReturnResolved(
  event: ReturnResolvedEvent,
  db: PrismaClient = prisma,
): Promise<ProcessReturnResult> {
  const {
    return_id: returnId,
    order_id: orderId,
    resolution,
    requires_physical_return: requiresPhysicalReturn,
    reason,
  } = event.data;

  if (!requiresPhysicalReturn || resolution === 'REJECTED') {
    return { status: 'IGNORED' };
  }

  const idempotencyKey = `return:${event.event_id}`;

  return db.$transaction(async (tx): Promise<ProcessReturnResult> => {
    const existingMovement = await tx.stockMovement.findUnique({ where: { idempotencyKey } });
    if (existingMovement) {
      return { status: 'DUPLICATE' };
    }

    const existingOutbox = await tx.outboxEvent.findMany({
      where: { correlationId: orderId, eventType: RoutingKey.RETURN_RECEIVED },
      select: { payload: true },
    });
    if (existingOutbox.some((row) => hasReturnOrCausation(row.payload, event.event_id, returnId))) {
      return { status: 'DUPLICATE' };
    }

    let sku = event.data.sku;
    let quantity = event.data.quantity;

    if (!sku || !quantity) {
      const reservation = await tx.stockReservation.findFirst({
        where: { orderId },
        orderBy: { createdAt: 'desc' },
        select: { sku: true, quantity: true },
      });
      if (!reservation) {
        return { status: 'IGNORED' };
      }
      sku = sku ?? reservation.sku;
      quantity = quantity ?? reservation.quantity;
    }

    const item = await tx.inventoryItem.findUnique({ where: { sku }, select: { sku: true } });
    if (!item) {
      return { status: 'IGNORED' };
    }

    const restocked = reason !== 'DAMAGED';
    const now = new Date();
    const nowIso = now.toISOString();

    if (restocked) {
      await tx.inventoryItem.update({
        where: { sku },
        data: { quantityOnHand: { increment: quantity } },
      });

      await tx.stockMovement.create({
        data: {
          sku,
          movementType: MovementType.RETURN_RECEIPT,
          quantityDelta: quantity,
          referenceId: returnId,
          idempotencyKey,
        },
      });

      const snapshot = await tx.inventoryItem.findUniqueOrThrow({
        where: { sku },
        include: {
          stockReservations: {
            where: { status: ReservationStatus.ACTIVE },
            select: { quantity: true },
          },
          seasonalThresholds: {
            where: { startDate: { lte: now }, endDate: { gte: now } },
            orderBy: { minStockLevel: 'desc' },
            take: 1,
            select: { minStockLevel: true },
          },
        },
      });

      const quantityReserved = snapshot.stockReservations.reduce((sum, r) => sum + r.quantity, 0);
      const quantityAvailable = Math.max(0, snapshot.quantityOnHand - quantityReserved);
      const reorderPoint =
        snapshot.seasonalThresholds[0]?.minStockLevel ?? snapshot.defaultReorderPoint;

      const stockChangedEvent: Extract<WarehouseEvent, { event_type: 'stock.level_changed' }> = {
        event_id: randomUUID(),
        event_type: RoutingKey.STOCK_LEVEL_CHANGED,
        event_version: 1,
        occurred_at: nowIso,
        producer: 'WAREHOUSE',
        correlation_id: orderId,
        causation_id: event.event_id,
        data: {
          sku: snapshot.sku,
          product_name: snapshot.productName,
          quantity_on_hand: snapshot.quantityOnHand,
          quantity_reserved: quantityReserved,
          quantity_available: quantityAvailable,
          reorder_point: reorderPoint,
          physical_store_stock: snapshot.physicalStoreStock,
          quantity_delta: quantity,
        },
      };

      await enqueueOutboxEvent(tx, stockChangedEvent);
    }

    const returnReceivedEvent: ReturnReceivedEventPayload = {
      event_id: randomUUID(),
      event_type: RoutingKey.RETURN_RECEIVED,
      event_version: 1,
      occurred_at: nowIso,
      producer: 'WAREHOUSE',
      correlation_id: orderId,
      causation_id: event.event_id,
      data: {
        return_id: returnId,
        order_id: orderId,
        sku,
        quantity,
        restocked,
      },
    };

    await enqueueOutboxEvent(tx, returnReceivedEvent);

    return { status: 'PROCESSED', restocked, event: returnReceivedEvent };
  });
}

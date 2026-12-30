import { randomUUID } from 'node:crypto';
import {
  MovementType,
  Prisma,
  ReservationStatus,
  RestockStatus,
  type PrismaClient,
} from '../generated/prisma/client.js';
import { prisma } from '../lib/prisma.js';
import { enqueueOutboxEvent } from '../messaging/OutboxRelay.js';
import type {
  RestockConfirmedEvent,
  RestockDelayedEvent,
  RestockDispatchedEvent,
  ShipmentDeliveredEvent,
} from '../messaging/incomingSchemas.js';
import type { WarehouseEvent } from '../messaging/schemas.js';
import { RoutingKey } from '../messaging/topology.js';
import { reserveWaitingOrders } from './priorityReservationService.js';

export type RestockReceivedEventPayload = Extract<
  WarehouseEvent,
  { event_type: 'restock.received' }
>;

export type RestockDeliveryResult =
  | { status: 'IGNORED' }
  | { status: 'DUPLICATE' }
  | {
      status: 'BOOKED';
      quantityReceived: number;
      isComplete: boolean;
      restockStatus: RestockStatus;
      event: RestockReceivedEventPayload;
    };

export async function handleRestockConfirmed(
  event: RestockConfirmedEvent,
  db: PrismaClient = prisma,
): Promise<boolean> {
  const { restock_order_id: restockOrderId, expected_delivery_date: expectedDate } = event.data;
  const existing = await db.restockOrder.findUnique({ where: { restockOrderId } });
  if (!existing || existing.status === RestockStatus.RECEIVED) {
    return false;
  }

  await db.restockOrder.update({
    where: { restockOrderId },
    data: {
      status:
        existing.status === RestockStatus.ORDERED ? RestockStatus.CONFIRMED : existing.status,
      expectedDeliveryDate: new Date(expectedDate),
    },
  });

  return true;
}

export async function handleRestockDispatched(
  event: RestockDispatchedEvent,
  db: PrismaClient = prisma,
): Promise<boolean> {
  const {
    restock_order_id: restockOrderId,
    quantity_dispatched: quantityDispatched,
    dispatched_at: dispatchedAt,
  } = event.data;
  const existing = await db.restockOrder.findUnique({ where: { restockOrderId } });
  if (!existing || existing.status === RestockStatus.RECEIVED) {
    return false;
  }

  try {
    await db.restockDispatch.create({
      data: {
        eventId: event.event_id,
        restockOrderId,
        quantityDispatched,
        dispatchedAt: new Date(dispatchedAt),
      },
    });
    return true;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return false;
    }
    throw error;
  }
}

export async function handleRestockDelayed(
  event: RestockDelayedEvent,
  db: PrismaClient = prisma,
): Promise<boolean> {
  const { restock_order_id: restockOrderId, exception } = event.data;
  const existing = await db.restockOrder.findUnique({ where: { restockOrderId } });
  if (!existing || existing.status === RestockStatus.RECEIVED) {
    return false;
  }

  await db.restockOrder.update({
    where: { restockOrderId },
    data: {
      status: RestockStatus.DELAYED,
      ...(exception.revised_date ? { expectedDeliveryDate: new Date(exception.revised_date) } : {}),
    },
  });

  return true;
}

export async function handleRestockShipmentDelivered(
  event: ShipmentDeliveredEvent,
  db: PrismaClient = prisma,
): Promise<RestockDeliveryResult> {
  if (
    event.data.leg !== 'SUPPLIER_TO_WAREHOUSE' ||
    event.data.reference_type !== 'RESTOCK_ORDER'
  ) {
    return { status: 'IGNORED' };
  }

  const restockOrderId = event.data.reference_id;
  const idempotencyKey = `restock-delivery:${event.data.shipment_id}`;
  const deliveredAt = new Date(event.data.delivered_at);

  const result = await db.$transaction(async (tx): Promise<RestockDeliveryResult> => {
    const duplicate = await tx.stockMovement.findUnique({ where: { idempotencyKey } });
    if (duplicate) {
      return { status: 'DUPLICATE' };
    }

    const order = await tx.restockOrder.findUnique({ where: { restockOrderId } });
    if (!order || order.status === RestockStatus.RECEIVED) {
      return { status: 'IGNORED' };
    }

    const remaining = order.quantityOrdered - order.quantityReceived;
    if (remaining <= 0) {
      return { status: 'IGNORED' };
    }

    const oldestDispatch = await tx.restockDispatch.findFirst({
      where: { restockOrderId, deliveredAt: null },
      orderBy: [{ dispatchedAt: 'asc' }, { createdAt: 'asc' }],
    });

    if (oldestDispatch) {
      await tx.restockDispatch.update({
        where: { eventId: oldestDispatch.eventId },
        data: { deliveredAt },
      });
    }

    const deliveredQty = oldestDispatch
      ? Math.min(oldestDispatch.quantityDispatched, remaining)
      : remaining;
    const newQuantityReceived = order.quantityReceived + deliveredQty;
    const isComplete = newQuantityReceived >= order.quantityOrdered;
    const nextStatus = isComplete ? RestockStatus.RECEIVED : RestockStatus.PARTIALLY_RECEIVED;
    const now = new Date();
    const nowIso = now.toISOString();

    await tx.inventoryItem.update({
      where: { sku: order.sku },
      data: { quantityOnHand: { increment: deliveredQty } },
    });

    await tx.stockMovement.create({
      data: {
        sku: order.sku,
        movementType: MovementType.RESTOCK_RECEIPT,
        quantityDelta: deliveredQty,
        referenceId: restockOrderId,
        idempotencyKey,
      },
    });

    await tx.restockOrder.update({
      where: { restockOrderId },
      data: {
        quantityReceived: newQuantityReceived,
        status: nextStatus,
        ...(isComplete ? { receivedAt: deliveredAt } : {}),
      },
    });

    const snapshot = await tx.inventoryItem.findUniqueOrThrow({
      where: { sku: order.sku },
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
      correlation_id: restockOrderId,
      causation_id: event.event_id,
      data: {
        sku: snapshot.sku,
        product_name: snapshot.productName,
        quantity_on_hand: snapshot.quantityOnHand,
        quantity_reserved: quantityReserved,
        quantity_available: quantityAvailable,
        reorder_point: reorderPoint,
        physical_store_stock: snapshot.physicalStoreStock,
        quantity_delta: deliveredQty,
      },
    };

    const restockReceivedEvent: RestockReceivedEventPayload = {
      event_id: randomUUID(),
      event_type: RoutingKey.RESTOCK_RECEIVED,
      event_version: 1,
      occurred_at: nowIso,
      producer: 'WAREHOUSE',
      correlation_id: restockOrderId,
      causation_id: event.event_id,
      data: {
        restock_order_id: restockOrderId,
        sku: order.sku,
        quantity_received: deliveredQty,
        is_complete: isComplete,
      },
    };

    await enqueueOutboxEvent(tx, stockChangedEvent);
    await enqueueOutboxEvent(tx, restockReceivedEvent);

    return {
      status: 'BOOKED',
      quantityReceived: deliveredQty,
      isComplete,
      restockStatus: nextStatus,
      event: restockReceivedEvent,
    };
  });

  if (result.status === 'BOOKED') {
    await reserveWaitingOrders(db);
  }

  return result;
}

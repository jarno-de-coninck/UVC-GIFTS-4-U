import { randomUUID } from 'node:crypto';
import {
  MovementType,
  ReservationStatus,
  type PrismaClient,
} from '../generated/prisma/client.js';
import { prisma } from '../lib/prisma.js';
import { enqueueOutboxEvent } from '../messaging/OutboxRelay.js';
import type {
  ReturnResolvedEvent,
  ReturnShipmentDeliveredEvent,
} from '../messaging/returnSchemas.js';
import type { WarehouseEvent } from '../messaging/schemas.js';
import { RoutingKey } from '../messaging/topology.js';
import { reserveWaitingOrders } from './priorityReservationService.js';

export type ReturnReceivedEventPayload = Extract<
  WarehouseEvent,
  { event_type: 'return.received' }
>;

export type RegisterReturnResult =
  | { status: 'IGNORED' }
  | { status: 'DUPLICATE' }
  | { status: 'PENDING_DELIVERY'; returnId: string };

export type ProcessReturnDeliveryResult =
  | { status: 'IGNORED' }
  | { status: 'NOT_FOUND' }
  | { status: 'DUPLICATE' }
  | { status: 'PROCESSED'; restocked: boolean; event: ReturnReceivedEventPayload };

export async function processReturnResolved(
  event: ReturnResolvedEvent,
  db: PrismaClient = prisma,
): Promise<RegisterReturnResult> {
  const {
    return_id: returnId,
    order_id: orderId,
    order_item_id: orderItemId,
    sku,
    quantity,
    reason,
    resolution,
    requires_physical_return: requiresPhysicalReturn,
  } = event.data;

  if (!requiresPhysicalReturn || resolution === 'REJECTED') {
    return { status: 'IGNORED' };
  }

  return db.$transaction(async (tx): Promise<RegisterReturnResult> => {
    const existing = await tx.pendingReturn.findUnique({ where: { returnId } });
    if (existing) {
      return { status: 'DUPLICATE' };
    }

    const item = await tx.inventoryItem.findUnique({ where: { sku }, select: { sku: true } });
    if (!item) {
      return { status: 'IGNORED' };
    }

    await tx.pendingReturn.create({
      data: {
        returnId,
        orderId,
        orderItemId,
        sku,
        quantity,
        reason,
        resolution,
      },
    });

    return { status: 'PENDING_DELIVERY', returnId };
  });
}

export async function processReturnDelivery(
  event: ReturnShipmentDeliveredEvent,
  db: PrismaClient = prisma,
): Promise<ProcessReturnDeliveryResult> {
  const {
    shipment_id: shipmentId,
    leg,
    reference_type: referenceType,
    reference_id: returnId,
    delivered_at: deliveredAt,
  } = event.data;

  if (leg !== 'CUSTOMER_TO_WAREHOUSE' || referenceType !== 'RETURN') {
    return { status: 'IGNORED' };
  }

  const idempotencyKey = `return-delivery:${shipmentId}`;

  const result = await db.$transaction(async (tx): Promise<ProcessReturnDeliveryResult> => {
    const pending = await tx.pendingReturn.findUnique({ where: { returnId } });
    if (!pending) {
      return { status: 'NOT_FOUND' };
    }

    if (pending.receivedAt !== null) {
      return { status: 'DUPLICATE' };
    }

    const existingMovement = await tx.stockMovement.findUnique({ where: { idempotencyKey } });
    if (existingMovement) {
      return { status: 'DUPLICATE' };
    }

    const restocked = pending.reason !== 'DAMAGED';
    const now = new Date();
    const nowIso = now.toISOString();

    if (restocked) {
      await tx.inventoryItem.update({
        where: { sku: pending.sku },
        data: { quantityOnHand: { increment: pending.quantity } },
      });

      await tx.stockMovement.create({
        data: {
          sku: pending.sku,
          movementType: MovementType.RETURN_RECEIPT,
          quantityDelta: pending.quantity,
          referenceId: returnId,
          idempotencyKey,
        },
      });

      const snapshot = await tx.inventoryItem.findUniqueOrThrow({
        where: { sku: pending.sku },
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
        correlation_id: pending.orderId,
        causation_id: event.event_id,
        data: {
          sku: snapshot.sku,
          product_name: snapshot.productName,
          quantity_on_hand: snapshot.quantityOnHand,
          quantity_reserved: quantityReserved,
          quantity_available: quantityAvailable,
          reorder_point: reorderPoint,
          physical_store_stock: snapshot.physicalStoreStock,
          quantity_delta: pending.quantity,
        },
      };

      await enqueueOutboxEvent(tx, stockChangedEvent);
    }

    await tx.pendingReturn.update({
      where: { returnId },
      data: { receivedAt: new Date(deliveredAt) },
    });

    const returnReceivedEvent: ReturnReceivedEventPayload = {
      event_id: randomUUID(),
      event_type: RoutingKey.RETURN_RECEIVED,
      event_version: 1,
      occurred_at: nowIso,
      producer: 'WAREHOUSE',
      correlation_id: pending.orderId,
      causation_id: event.event_id,
      data: {
        return_id: returnId,
        order_id: pending.orderId,
        sku: pending.sku,
        quantity: pending.quantity,
        restocked,
      },
    };

    await enqueueOutboxEvent(tx, returnReceivedEvent);

    return { status: 'PROCESSED', restocked, event: returnReceivedEvent };
  });

  if (result.status === 'PROCESSED' && result.restocked) {
    await reserveWaitingOrders(db);
  }

  return result;
}

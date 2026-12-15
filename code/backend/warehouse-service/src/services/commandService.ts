import { randomUUID } from 'node:crypto';
import {
  PriorityTier,
  ReservationStatus,
  RestockStatus,
  RestockTrigger,
  type PrismaClient,
} from '../generated/prisma/client.js';
import { prisma } from '../lib/prisma.js';
import { enqueueOutboxEvent } from '../messaging/OutboxRelay.js';
import type {
  OrderPriorityChangedEvent,
  ReprintRequestedEvent,
  RestockExtraRequestedEvent,
} from '../messaging/commandSchemas.js';
import type { WarehouseEvent } from '../messaging/schemas.js';
import { RoutingKey } from '../messaging/topology.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_LEAD_TIME_DAYS = 14;
const DEFAULT_PRINT_READY_DAYS = 2;

const WAREHOUSE_ADDRESS = {
  street: 'Industrieweg 1',
  postal_code: '4301 AA',
  city: 'Zierikzee',
  country: 'NL',
} as const;

const PRINTZ_ADDRESS = {
  street: 'Drukkerijweg 8',
  postal_code: '4332 AA',
  city: 'Middelburg',
  country: 'NL',
} as const;

function hasCausationId(payload: string, eventId: string): boolean {
  try {
    return (JSON.parse(payload) as { causation_id?: unknown }).causation_id === eventId;
  } catch {
    return false;
  }
}

export type ExtraRestockResult =
  | { status: 'DUPLICATE' }
  | { status: 'NOT_FOUND' }
  | {
      status: 'ORDERED';
      restockOrderId: string;
      event: Extract<WarehouseEvent, { event_type: 'restock.ordered' }>;
    };

export type ReprintResult =
  | { status: 'DUPLICATE' }
  | {
      status: 'INSUFFICIENT_STOCK';
      event: Extract<WarehouseEvent, { event_type: 'stock.out_of_stock' }>;
    }
  | {
      status: 'REPRINT_QUEUED';
      reservedEvent: Extract<WarehouseEvent, { event_type: 'stock.reserved' }>;
      printCommand: Extract<WarehouseEvent, { event_type: 'print.requested' }>;
      transportCommand: Extract<WarehouseEvent, { event_type: 'transport.requested' }>;
    };

export async function handleRestockExtraRequested(
  event: RestockExtraRequestedEvent,
  db: PrismaClient = prisma,
): Promise<ExtraRestockResult> {
  const { action_id: actionId, sku, quantity } = event.data;

  return db.$transaction(async (tx): Promise<ExtraRestockResult> => {
    const existingOutbox = await tx.outboxEvent.findMany({
      where: { eventType: RoutingKey.RESTOCK_ORDERED },
      select: { payload: true },
    });
    if (existingOutbox.some((row) => hasCausationId(row.payload, event.event_id))) {
      return { status: 'DUPLICATE' };
    }

    const item = await tx.inventoryItem.findUnique({ where: { sku }, select: { sku: true } });
    if (!item) {
      return { status: 'NOT_FOUND' };
    }

    const now = new Date();
    const restockOrderId = randomUUID();
    const requestedDeliveryDate = new Date(now.getTime() + DEFAULT_LEAD_TIME_DAYS * DAY_MS);

    await tx.restockOrder.create({
      data: {
        restockOrderId,
        sku,
        quantityOrdered: quantity,
        triggerType: RestockTrigger.MANUAL,
        status: RestockStatus.ORDERED,
        expectedDeliveryDate: requestedDeliveryDate,
      },
    });

    const orderedEvent: Extract<WarehouseEvent, { event_type: 'restock.ordered' }> = {
      event_id: randomUUID(),
      event_type: RoutingKey.RESTOCK_ORDERED,
      event_version: 1,
      occurred_at: now.toISOString(),
      producer: 'WAREHOUSE',
      correlation_id: restockOrderId,
      causation_id: event.event_id,
      data: {
        restock_order_id: restockOrderId,
        sku,
        quantity_ordered: quantity,
        trigger_type: 'MANUAL',
        requested_delivery_date: requestedDeliveryDate.toISOString(),
        action_id: actionId,
      },
    };

    await enqueueOutboxEvent(tx, orderedEvent);
    return { status: 'ORDERED', restockOrderId, event: orderedEvent };
  });
}

export async function handleReprintRequested(
  event: ReprintRequestedEvent,
  db: PrismaClient = prisma,
): Promise<ReprintResult> {
  const {
    action_id: actionId,
    order_id: orderId,
    order_item_id: orderItemId,
    sku,
    quantity,
    reason,
  } = event.data;

  return db.$transaction(async (tx): Promise<ReprintResult> => {
    const existingOutbox = await tx.outboxEvent.findMany({
      where: {
        correlationId: orderId,
        eventType: { in: [RoutingKey.PRINT_REQUESTED, RoutingKey.STOCK_OUT_OF_STOCK] },
      },
      select: { payload: true },
    });
    if (existingOutbox.some((row) => hasCausationId(row.payload, event.event_id))) {
      return { status: 'DUPLICATE' };
    }

    const item = await tx.inventoryItem.findUnique({
      where: { sku },
      include: {
        stockReservations: {
          where: { status: ReservationStatus.ACTIVE },
          select: { quantity: true },
        },
        restockOrders: {
          where: { status: { not: RestockStatus.RECEIVED } },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { restockOrderId: true },
        },
      },
    });

    const reserved = item
      ? item.stockReservations.reduce((sum, r) => sum + r.quantity, 0)
      : 0;
    const available = item ? Math.max(0, item.quantityOnHand - reserved) : 0;
    const now = new Date();
    const nowIso = now.toISOString();

    if (!item || available < quantity) {
      const openRestockId = item?.restockOrders[0]?.restockOrderId;
      const outOfStockEvent: Extract<WarehouseEvent, { event_type: 'stock.out_of_stock' }> = {
        event_id: randomUUID(),
        event_type: RoutingKey.STOCK_OUT_OF_STOCK,
        event_version: 1,
        occurred_at: nowIso,
        producer: 'WAREHOUSE',
        correlation_id: orderId,
        causation_id: event.event_id,
        data: {
          order_id: orderId,
          sku,
          quantity_requested: quantity,
          quantity_available: available,
          ...(openRestockId ? { restock_order_id: openRestockId } : {}),
          exception: {
            exception_type: 'OUT_OF_STOCK',
            problem_dimension: 'QUANTITY',
            reason: `Not enough stock for reprint of ${sku}: requested ${quantity}, available ${available}`,
          },
        },
      };

      await enqueueOutboxEvent(tx, outOfStockEvent);
      return { status: 'INSUFFICIENT_STOCK', event: outOfStockEvent };
    }

    const previousReservation = await tx.stockReservation.findFirst({
      where: { orderId },
      orderBy: { createdAt: 'desc' },
      select: { priorityTier: true },
    });
    const priorityTier = previousReservation?.priorityTier ?? PriorityTier.B2C;
    const isPriority = priorityTier === PriorityTier.B2B;

    const created = await tx.stockReservation.create({
      data: {
        orderId,
        sku,
        quantity,
        priorityTier,
        status: ReservationStatus.ACTIVE,
      },
    });

    const reservedEvent: Extract<WarehouseEvent, { event_type: 'stock.reserved' }> = {
      event_id: randomUUID(),
      event_type: RoutingKey.STOCK_RESERVED,
      event_version: 1,
      occurred_at: nowIso,
      producer: 'WAREHOUSE',
      correlation_id: orderId,
      causation_id: event.event_id,
      data: {
        order_id: orderId,
        is_priority: isPriority,
        items: [{ reservation_id: created.reservationId, sku, quantity }],
      },
    };

    const printCommand: Extract<WarehouseEvent, { event_type: 'print.requested' }> = {
      event_id: randomUUID(),
      event_type: RoutingKey.PRINT_REQUESTED,
      event_version: 1,
      occurred_at: nowIso,
      producer: 'WAREHOUSE',
      correlation_id: orderId,
      causation_id: event.event_id,
      data: {
        print_job_id: randomUUID(),
        order_id: orderId,
        order_number: `REPRINT-${orderId.slice(0, 8)}`,
        is_priority: isPriority,
        is_reprint: true,
        action_id: actionId,
        items: [
          {
            order_item_id: orderItemId,
            sku,
            quantity,
            personalisation: { type: 'TEXT', text: reason },
          },
        ],
        ship_to: { ...WAREHOUSE_ADDRESS },
        required_ready_date: new Date(
          now.getTime() + DEFAULT_PRINT_READY_DAYS * DAY_MS,
        ).toISOString(),
      },
    };

    const transportCommand: Extract<WarehouseEvent, { event_type: 'transport.requested' }> = {
      event_id: randomUUID(),
      event_type: RoutingKey.TRANSPORT_REQUESTED,
      event_version: 1,
      occurred_at: nowIso,
      producer: 'WAREHOUSE',
      correlation_id: orderId,
      causation_id: event.event_id,
      data: {
        request_id: randomUUID(),
        leg: 'WAREHOUSE_TO_PRINTZ',
        reference_type: 'ORDER',
        reference_id: orderId,
        origin: { ...WAREHOUSE_ADDRESS },
        destination: { ...PRINTZ_ADDRESS },
        parcel: {
          weight_kg: Math.round(0.3 * quantity * 1000) / 1000,
          volume_cm3: 1500 * quantity,
        },
        is_priority: isPriority,
        requested_pickup_date: nowIso,
      },
    };

    await enqueueOutboxEvent(tx, reservedEvent);
    await enqueueOutboxEvent(tx, printCommand);
    await enqueueOutboxEvent(tx, transportCommand);

    return { status: 'REPRINT_QUEUED', reservedEvent, printCommand, transportCommand };
  });
}

export async function handleOrderPriorityChanged(
  event: OrderPriorityChangedEvent,
  db: PrismaClient = prisma,
): Promise<number> {
  const { order_id: orderId, is_priority: isPriority } = event.data;
  const updated = await db.stockReservation.updateMany({
    where: { orderId, status: ReservationStatus.ACTIVE },
    data: { priorityTier: isPriority ? PriorityTier.B2B : PriorityTier.B2C },
  });
  return updated.count;
}

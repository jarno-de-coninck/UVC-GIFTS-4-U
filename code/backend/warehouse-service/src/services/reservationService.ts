import { randomUUID } from 'node:crypto';
import {
  PriorityTier,
  ReservationStatus,
  RestockStatus,
  type PrismaClient,
} from '../generated/prisma/client.js';
import { prisma } from '../lib/prisma.js';
import { enqueueOutboxEvent } from '../messaging/OutboxRelay.js';
import type { OrderReceivedEvent } from '../messaging/incomingSchemas.js';
import type { WarehouseEvent } from '../messaging/schemas.js';
import { RoutingKey } from '../messaging/topology.js';
import { checkAndOrderRestockInTx } from './restockService.js';
import { parcelForItems, PRINTZ_ADDRESS, WAREHOUSE_ADDRESS } from './skuDimensions.js';

export interface StockShortage {
  sku: string;
  quantity_requested: number;
  quantity_available: number;
}

export type StockReservedEventPayload = Extract<WarehouseEvent, { event_type: 'stock.reserved' }>;
export type StockOutOfStockEventPayload = Extract<
  WarehouseEvent,
  { event_type: 'stock.out_of_stock' }
>;
export type PrintRequestedEventPayload = Extract<WarehouseEvent, { event_type: 'print.requested' }>;
export type TransportRequestedEventPayload = Extract<
  WarehouseEvent,
  { event_type: 'transport.requested' }
>;

export type ReserveOrderResult =
  | { status: 'DUPLICATE' }
  | {
      status: 'INSUFFICIENT_STOCK';
      shortages: StockShortage[];
      events: StockOutOfStockEventPayload[];
    }
  | {
      status: 'RESERVED';
      event: StockReservedEventPayload;
      printCommand?: PrintRequestedEventPayload;
      transportCommand?: TransportRequestedEventPayload;
    };

const PRINT_LEAD_BUFFER_MS = 2 * 24 * 60 * 60 * 1000;

function computeRequiredReadyDate(promisedDeliveryDate: string, now: Date): string {
  const promisedMs = Date.parse(promisedDeliveryDate);
  const targetMs = Number.isNaN(promisedMs)
    ? now.getTime() + PRINT_LEAD_BUFFER_MS
    : Math.max(now.getTime(), promisedMs - PRINT_LEAD_BUFFER_MS);
  return new Date(targetMs).toISOString();
}

let reservationQueue: Promise<void> = Promise.resolve();

function withReservationLock<T>(work: () => Promise<T>): Promise<T> {
  const previous = reservationQueue;
  let release!: () => void;
  reservationQueue = new Promise<void>((resolve) => {
    release = resolve;
  });

  return previous.then(async () => {
    try {
      return await work();
    } finally {
      release();
    }
  });
}

function hasCausationId(payload: string, eventId: string): boolean {
  try {
    return (JSON.parse(payload) as { causation_id?: unknown }).causation_id === eventId;
  } catch {
    return false;
  }
}

export function reserveOrder(
  event: OrderReceivedEvent,
  db: PrismaClient = prisma,
  options?: { isRetry?: boolean },
): Promise<ReserveOrderResult> {
  const isRetry = options?.isRetry ?? false;

  return withReservationLock(() =>
    db.$transaction(async (tx): Promise<ReserveOrderResult> => {
      const { order_id: orderId, is_priority: isPriority, items } = event.data;

      const existingCount = await tx.stockReservation.count({
        where: { orderId },
      });
      if (existingCount > 0) {
        await tx.waitingOrder.deleteMany({ where: { orderId } });
        return { status: 'DUPLICATE' };
      }

      if (!isRetry) {
        const existingOutOfStock = await tx.outboxEvent.findMany({
          where: { correlationId: orderId, eventType: RoutingKey.STOCK_OUT_OF_STOCK },
          select: { payload: true },
        });
        if (existingOutOfStock.some((row) => hasCausationId(row.payload, event.event_id))) {
          return { status: 'DUPLICATE' };
        }
      }

      await tx.warehouseOrder.upsert({
        where: { orderId },
        create: {
          orderId,
          orderNumber: event.data.order_number,
          isPriority,
          shipToJson: JSON.stringify(event.data.delivery_address),
          itemsJson: JSON.stringify(items),
          promisedDeliveryDate: new Date(event.data.promised_delivery_date),
        },
        update: {
          orderNumber: event.data.order_number,
          isPriority,
          shipToJson: JSON.stringify(event.data.delivery_address),
          itemsJson: JSON.stringify(items),
          promisedDeliveryDate: new Date(event.data.promised_delivery_date),
        },
      });

      const requestedBySku = new Map<string, number>();
      for (const item of items) {
        requestedBySku.set(item.sku, (requestedBySku.get(item.sku) ?? 0) + item.quantity);
      }

      const skus = [...requestedBySku.keys()];
      const inventoryRows = await tx.inventoryItem.findMany({
        where: { sku: { in: skus } },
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

      const inventoryBySku = new Map(inventoryRows.map((row) => [row.sku, row]));
      const shortages: StockShortage[] = [];

      for (const [sku, quantityRequested] of requestedBySku) {
        const row = inventoryBySku.get(sku);
        const reserved = row
          ? row.stockReservations.reduce((sum, r) => sum + r.quantity, 0)
          : 0;
        const available = row ? Math.max(0, row.quantityOnHand - reserved) : 0;

        if (!row || available < quantityRequested) {
          shortages.push({
            sku,
            quantity_requested: quantityRequested,
            quantity_available: available,
          });
        }
      }

      if (shortages.length > 0) {
        await tx.waitingOrder.upsert({
          where: { orderId },
          create: {
            orderId,
            isPriority,
            occurredAt: new Date(event.occurred_at),
            payload: JSON.stringify(event),
          },
          update: {
            isPriority,
            payload: JSON.stringify(event),
          },
        });

        if (isRetry) {
          return { status: 'INSUFFICIENT_STOCK', shortages, events: [] };
        }

        const now = new Date().toISOString();
        const events: StockOutOfStockEventPayload[] = [];

        for (const shortage of shortages) {
          const openRestockId = inventoryBySku.get(shortage.sku)?.restockOrders[0]?.restockOrderId;
          const outOfStockEvent: StockOutOfStockEventPayload = {
            event_id: randomUUID(),
            event_type: RoutingKey.STOCK_OUT_OF_STOCK,
            event_version: 1,
            occurred_at: now,
            producer: 'WAREHOUSE',
            correlation_id: orderId,
            causation_id: event.event_id,
            data: {
              order_id: orderId,
              sku: shortage.sku,
              quantity_requested: shortage.quantity_requested,
              quantity_available: shortage.quantity_available,
              ...(openRestockId ? { restock_order_id: openRestockId } : {}),
              exception: {
                exception_type: 'OUT_OF_STOCK',
                problem_dimension: 'QUANTITY',
                reason: `Not enough stock for ${shortage.sku}: requested ${shortage.quantity_requested}, available ${shortage.quantity_available}`,
              },
            },
          };

          await enqueueOutboxEvent(tx, outOfStockEvent);
          events.push(outOfStockEvent);
        }

        return { status: 'INSUFFICIENT_STOCK', shortages, events };
      }

      await tx.waitingOrder.deleteMany({ where: { orderId } });

      const priorityTier = isPriority ? PriorityTier.B2B : PriorityTier.B2C;
      const reservedItems: Array<{ reservation_id: string; sku: string; quantity: number }> = [];

      for (const item of items) {
        const created = await tx.stockReservation.create({
          data: {
            orderId,
            sku: item.sku,
            quantity: item.quantity,
            priorityTier,
            status: ReservationStatus.ACTIVE,
          },
        });
        reservedItems.push({
          reservation_id: created.reservationId,
          sku: created.sku,
          quantity: created.quantity,
        });
      }

      const now = new Date();
      const nowIso = now.toISOString();

      const reservedEvent: StockReservedEventPayload = {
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
          items: reservedItems,
        },
      };

      await enqueueOutboxEvent(tx, reservedEvent);

      for (const sku of skus) {
        await checkAndOrderRestockInTx(tx, sku, { now });
      }

      const printItems = items.filter((item) => item.personalisation !== undefined);
      if (printItems.length === 0) {
        return { status: 'RESERVED', event: reservedEvent };
      }

      const printCommand: PrintRequestedEventPayload = {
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
          order_number: event.data.order_number,
          is_priority: isPriority,
          is_reprint: false,
          items: printItems,
          ship_to: event.data.delivery_address,
          required_ready_date: computeRequiredReadyDate(event.data.promised_delivery_date, now),
        },
      };

      const transportCommand: TransportRequestedEventPayload = {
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
          parcel: parcelForItems(printItems),
          is_priority: isPriority,
          requested_pickup_date: nowIso,
        },
      };

      await enqueueOutboxEvent(tx, printCommand);
      await enqueueOutboxEvent(tx, transportCommand);

      return { status: 'RESERVED', event: reservedEvent, printCommand, transportCommand };
    }),
  );
}

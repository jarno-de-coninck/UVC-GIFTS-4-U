import { randomUUID } from 'node:crypto';
import {
  PriorityTier,
  ReservationStatus,
  type PrismaClient,
} from '../generated/prisma/client.js';
import { prisma } from '../lib/prisma.js';
import { enqueueOutboxEvent } from '../messaging/OutboxRelay.js';
import type { OrderReceivedEvent } from '../messaging/incomingSchemas.js';
import type { WarehouseEvent } from '../messaging/schemas.js';
import { RoutingKey } from '../messaging/topology.js';

export interface StockShortage {
  sku: string;
  quantity_requested: number;
  quantity_available: number;
}

export type ReserveOrderResult =
  | { status: 'DUPLICATE' }
  | { status: 'INSUFFICIENT_STOCK'; shortages: StockShortage[] }
  | { status: 'RESERVED'; event: Extract<WarehouseEvent, { event_type: 'stock.reserved' }> };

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

export function reserveOrder(
  event: OrderReceivedEvent,
  db: PrismaClient = prisma,
): Promise<ReserveOrderResult> {
  return withReservationLock(() =>
    db.$transaction(async (tx): Promise<ReserveOrderResult> => {
      const { order_id: orderId, is_priority: isPriority, items } = event.data;

      const existingCount = await tx.stockReservation.count({
        where: { orderId },
      });
      if (existingCount > 0) {
        return { status: 'DUPLICATE' };
      }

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
        return { status: 'INSUFFICIENT_STOCK', shortages };
      }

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

      const reservedEvent: Extract<WarehouseEvent, { event_type: 'stock.reserved' }> = {
        event_id: randomUUID(),
        event_type: RoutingKey.STOCK_RESERVED,
        event_version: 1,
        occurred_at: new Date().toISOString(),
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

      return { status: 'RESERVED', event: reservedEvent };
    }),
  );
}

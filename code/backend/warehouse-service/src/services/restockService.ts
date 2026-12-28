import { randomUUID } from 'node:crypto';
import {
  MovementType,
  ReservationStatus,
  RestockStatus,
  RestockTrigger,
  type Prisma,
  type PrismaClient,
} from '../generated/prisma/client.js';
import { ValidationError } from '../lib/errors.js';
import { prisma } from '../lib/prisma.js';
import { enqueueOutboxEvent } from '../messaging/OutboxRelay.js';
import type { WarehouseEvent } from '../messaging/schemas.js';
import { RoutingKey } from '../messaging/topology.js';

export type RestockOrderedEventPayload = Extract<WarehouseEvent, { event_type: 'restock.ordered' }>;

const DAY_MS = 24 * 60 * 60 * 1000;
const DEMAND_WINDOW_DAYS = 14;

let configuredLeadTimeDays: number | null = null;

export function getRestockLeadTimeDays(): number {
  if (configuredLeadTimeDays !== null) {
    return configuredLeadTimeDays;
  }
  const envVal = Number(process.env.RESTOCK_LEAD_TIME_DAYS);
  if (Number.isInteger(envVal) && envVal >= 1) {
    return envVal;
  }
  return 14;
}

export function setRestockLeadTimeDays(days: number): void {
  if (!Number.isInteger(days) || days < 1) {
    throw new ValidationError('Restock lead time must be a positive integer number of days.');
  }
  configuredLeadTimeDays = days;
}

export function resetRestockLeadTimeDays(): void {
  configuredLeadTimeDays = null;
}

export interface AutoRestockOptions {
  now?: Date;
  leadTimeDays?: number;
  avgDailySales?: number;
}

export interface AutoRestockResult {
  restockOrderId: string;
  event: RestockOrderedEventPayload;
}

async function estimateAverageDailySales(
  tx: Prisma.TransactionClient,
  sku: string,
  now: Date,
): Promise<number> {
  const since = new Date(now.getTime() - DEMAND_WINDOW_DAYS * DAY_MS);
  const outgoing = await tx.stockMovement.findMany({
    where: {
      sku,
      movementType: { in: [MovementType.ORDER_RESERVATION, MovementType.PHYSICAL_STORE_RESTOCK] },
      quantityDelta: { lt: 0 },
      createdAt: { gte: since, lte: now },
    },
    select: { quantityDelta: true },
  });

  const totalUsed = outgoing.reduce((sum, m) => sum + Math.abs(m.quantityDelta), 0);
  return totalUsed / DEMAND_WINDOW_DAYS;
}

export async function checkAndOrderRestockInTx(
  tx: Prisma.TransactionClient,
  sku: string,
  options: AutoRestockOptions = {},
): Promise<AutoRestockResult | null> {
  const now = options.now ?? new Date();
  const leadTimeDays = options.leadTimeDays ?? getRestockLeadTimeDays();
  const lookaheadEnd = new Date(now.getTime() + leadTimeDays * DAY_MS);

  const item = await tx.inventoryItem.findUnique({
    where: { sku },
    include: {
      stockReservations: {
        where: { status: ReservationStatus.ACTIVE },
        select: { quantity: true },
      },
      seasonalThresholds: {
        where: {
          startDate: { lte: lookaheadEnd },
          endDate: { gte: now },
        },
        orderBy: { minStockLevel: 'desc' },
        take: 1,
        select: { minStockLevel: true, batchSize: true },
      },
      restockOrders: {
        where: { status: { not: RestockStatus.RECEIVED } },
        take: 1,
        select: { restockOrderId: true },
      },
    },
  });

  if (!item || item.restockOrders.length > 0) {
    return null;
  }

  const quantityReserved = item.stockReservations.reduce((sum, r) => sum + r.quantity, 0);
  const quantityAvailable = Math.max(0, item.quantityOnHand - quantityReserved);
  const activeThreshold = item.seasonalThresholds[0];
  const activeReorderPoint = activeThreshold?.minStockLevel ?? item.defaultReorderPoint;
  const batchSize = activeThreshold?.batchSize ?? item.defaultBatchSize;

  const avgDailySales =
    options.avgDailySales ?? (await estimateAverageDailySales(tx, sku, now));
  const projectedDemand = Math.ceil(avgDailySales * leadTimeDays);
  const projectedAvailable = quantityAvailable - projectedDemand;

  if (projectedAvailable >= activeReorderPoint) {
    return null;
  }

  const restockOrderId = randomUUID();
  const requestedDeliveryDate = new Date(now.getTime() + leadTimeDays * DAY_MS);

  await tx.restockOrder.create({
    data: {
      restockOrderId,
      sku,
      quantityOrdered: batchSize,
      triggerType: RestockTrigger.AUTOMATIC,
      status: RestockStatus.ORDERED,
      expectedDeliveryDate: requestedDeliveryDate,
    },
  });

  const event: RestockOrderedEventPayload = {
    event_id: randomUUID(),
    event_type: RoutingKey.RESTOCK_ORDERED,
    event_version: 1,
    occurred_at: now.toISOString(),
    producer: 'WAREHOUSE',
    correlation_id: restockOrderId,
    data: {
      restock_order_id: restockOrderId,
      sku,
      quantity_ordered: batchSize,
      trigger_type: 'AUTOMATIC',
      requested_delivery_date: requestedDeliveryDate.toISOString(),
    },
  };

  await enqueueOutboxEvent(tx, event);

  return { restockOrderId, event };
}

export async function checkAndOrderRestock(
  sku: string,
  options: AutoRestockOptions = {},
  db: PrismaClient = prisma,
): Promise<AutoRestockResult | null> {
  return db.$transaction((tx) => checkAndOrderRestockInTx(tx, sku, options));
}

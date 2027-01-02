import { randomUUID } from 'node:crypto';
import { ReservationStatus, type PrismaClient } from '../generated/prisma/client.js';
import { prisma } from '../lib/prisma.js';
import { enqueueOutboxEvent } from '../messaging/OutboxRelay.js';
import type { OrderReceivedEvent } from '../messaging/incomingSchemas.js';
import type { WarehouseEvent } from '../messaging/schemas.js';
import { RoutingKey } from '../messaging/topology.js';
import {
  reserveOrdersByPriority,
  reserveWaitingOrders,
  type PriorityReservationOutcome,
} from './priorityReservationService.js';
import { recordPhysicalStoreRestock } from './stockMovementService.js';

export interface StoreRestockTransfer {
  sku: string;
  moved: number;
  physicalStoreStock: number;
  warehouseQuantityOnHand: number;
}

export interface PriorityAllocationResult {
  storeTransfers: StoreRestockTransfer[];
  orderResults: PriorityReservationOutcome[];
}

export async function simulatePhysicalStoreSales(
  salesBySku: Record<string, number>,
  db: PrismaClient = prisma,
): Promise<Record<string, number>> {
  const updated: Record<string, number> = {};

  for (const [sku, rawSold] of Object.entries(salesBySku)) {
    const sold = Math.max(0, Math.floor(rawSold));
    if (sold === 0) continue;

    const nextStock = await db.$transaction(async (tx): Promise<number | null> => {
      const now = new Date();
      const item = await tx.inventoryItem.findUnique({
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
      if (!item) return null;

      const targetStock = Math.max(0, item.physicalStoreStock - sold);
      if (targetStock === item.physicalStoreStock) {
        return targetStock;
      }

      const saved = await tx.inventoryItem.update({
        where: { sku },
        data: { physicalStoreStock: targetStock },
      });

      const quantityReserved = item.stockReservations.reduce((sum, r) => sum + r.quantity, 0);
      const quantityAvailable = Math.max(0, saved.quantityOnHand - quantityReserved);
      const reorderPoint = item.seasonalThresholds[0]?.minStockLevel ?? saved.defaultReorderPoint;

      const stockChangedEvent: Extract<WarehouseEvent, { event_type: 'stock.level_changed' }> = {
        event_id: randomUUID(),
        event_type: RoutingKey.STOCK_LEVEL_CHANGED,
        event_version: 1,
        occurred_at: now.toISOString(),
        producer: 'WAREHOUSE',
        correlation_id: randomUUID(),
        data: {
          sku: saved.sku,
          product_name: saved.productName,
          quantity_on_hand: saved.quantityOnHand,
          quantity_reserved: quantityReserved,
          quantity_available: quantityAvailable,
          reorder_point: reorderPoint,
          physical_store_stock: saved.physicalStoreStock,
          quantity_delta: 0,
        },
      };

      await enqueueOutboxEvent(tx, stockChangedEvent);
      return saved.physicalStoreStock;
    });

    if (nextStock !== null) {
      updated[sku] = nextStock;
    }
  }

  return updated;
}

export async function restockPhysicalStoreForSku(
  sku: string,
  db: PrismaClient = prisma,
): Promise<StoreRestockTransfer | null> {
  const item = await db.inventoryItem.findUnique({
    where: { sku },
    include: {
      stockReservations: {
        where: { status: ReservationStatus.ACTIVE },
        select: { quantity: true },
      },
    },
  });

  if (!item || item.physicalStoreStock >= item.physicalStoreMinStock) {
    return null;
  }

  const quantityReserved = item.stockReservations.reduce((sum, r) => sum + r.quantity, 0);
  const available = Math.max(0, item.quantityOnHand - quantityReserved);
  const needed = item.physicalStoreMinStock - item.physicalStoreStock;
  const moved = Math.min(needed, available);

  if (moved <= 0) {
    return null;
  }

  const transferId = randomUUID();
  const result = await recordPhysicalStoreRestock(
    {
      sku,
      quantity: moved,
      transferId,
      idempotencyKey: `physical-store:${transferId}`,
    },
    db,
  );

  const after = await db.inventoryItem.findUniqueOrThrow({
    where: { sku },
    select: { physicalStoreStock: true },
  });

  return {
    sku,
    moved,
    physicalStoreStock: after.physicalStoreStock,
    warehouseQuantityOnHand: result.quantity_on_hand,
  };
}

export async function restockPhysicalStoreAll(
  db: PrismaClient = prisma,
): Promise<StoreRestockTransfer[]> {
  const items = await db.inventoryItem.findMany({
    select: { sku: true, physicalStoreStock: true, physicalStoreMinStock: true },
    orderBy: { sku: 'asc' },
  });

  const transfers: StoreRestockTransfer[] = [];
  for (const item of items) {
    if (item.physicalStoreStock < item.physicalStoreMinStock) {
      const transfer = await restockPhysicalStoreForSku(item.sku, db);
      if (transfer) {
        transfers.push(transfer);
      }
    }
  }

  return transfers;
}

export async function allocateWithStorePriority(
  waitingOrders: readonly OrderReceivedEvent[],
  db: PrismaClient = prisma,
): Promise<PriorityAllocationResult> {
  const storeTransfers = await restockPhysicalStoreAll(db);
  const orderResults = await reserveOrdersByPriority(waitingOrders, db);
  return { storeTransfers, orderResults };
}

export async function allocateWaitingStock(
  db: PrismaClient = prisma,
): Promise<PriorityAllocationResult> {
  const storeTransfers = await restockPhysicalStoreAll(db);
  const orderResults = await reserveWaitingOrders(db);
  return { storeTransfers, orderResults };
}

export async function runPhysicalStoreTick(
  db: PrismaClient = prisma,
  salesBySku?: Record<string, number>,
): Promise<{ sales: Record<string, number>; transfers: StoreRestockTransfer[] }> {
  let effectiveSales = salesBySku;

  if (!effectiveSales) {
    const items = await db.inventoryItem.findMany({
      where: { physicalStoreStock: { gt: 0 } },
      select: { sku: true, physicalStoreStock: true },
    });
    effectiveSales = {};
    if (items.length > 0) {
      const picked = items[Math.floor(Math.random() * items.length)];
      effectiveSales[picked.sku] = Math.min(picked.physicalStoreStock, 1 + Math.floor(Math.random() * 2));
    }
  }

  const sales = await simulatePhysicalStoreSales(effectiveSales, db);
  const transfers = await restockPhysicalStoreAll(db);
  return { sales, transfers };
}

export function startPhysicalStoreSimulation(
  db: PrismaClient = prisma,
  intervalMs = Number(process.env.PHYSICAL_STORE_SIM_INTERVAL_MS || 60_000),
): () => void {
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) {
    return () => {};
  }

  const timer = setInterval(() => {
    void runPhysicalStoreTick(db).catch((err) => {
      console.error('Physical store simulation tick failed:', err);
    });
  }, intervalMs);

  timer.unref?.();
  return () => clearInterval(timer);
}

import { randomUUID } from 'node:crypto';
import {
  MovementType,
  ReservationStatus,
  type PrismaClient,
} from '../generated/prisma/client.js';
import { prisma } from '../lib/prisma.js';
import { enqueueOutboxEvent } from '../messaging/OutboxRelay.js';
import type { OrderReceivedEvent } from '../messaging/incomingSchemas.js';
import type { WarehouseEvent } from '../messaging/schemas.js';
import { RoutingKey } from '../messaging/topology.js';
import { reserveOrder, type ReserveOrderResult } from './reservationService.js';

export interface StoreRestockTransfer {
  sku: string;
  moved: number;
  physicalStoreStock: number;
  warehouseQuantityOnHand: number;
}

export interface PriorityAllocationResult {
  storeTransfers: StoreRestockTransfer[];
  orderResults: Array<{
    orderId: string;
    isPriority: boolean;
    result: ReserveOrderResult;
  }>;
}

export async function simulatePhysicalStoreSales(
  salesBySku: Record<string, number>,
  db: PrismaClient = prisma,
): Promise<Record<string, number>> {
  const updated: Record<string, number> = {};

  for (const [sku, rawSold] of Object.entries(salesBySku)) {
    const sold = Math.max(0, Math.floor(rawSold));
    if (sold === 0) continue;

    const item = await db.inventoryItem.findUnique({
      where: { sku },
      select: { physicalStoreStock: true },
    });
    if (!item) continue;

    const nextStock = Math.max(0, item.physicalStoreStock - sold);
    await db.inventoryItem.update({
      where: { sku },
      data: { physicalStoreStock: nextStock },
    });
    updated[sku] = nextStock;
  }

  return updated;
}

export async function restockPhysicalStoreForSku(
  sku: string,
  db: PrismaClient = prisma,
): Promise<StoreRestockTransfer | null> {
  return db.$transaction(async (tx): Promise<StoreRestockTransfer | null> => {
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

    const updated = await tx.inventoryItem.update({
      where: { sku },
      data: {
        quantityOnHand: { decrement: moved },
        physicalStoreStock: { increment: moved },
      },
    });

    const transferId = randomUUID();
    await tx.stockMovement.create({
      data: {
        sku,
        movementType: MovementType.PHYSICAL_STORE_RESTOCK,
        quantityDelta: -moved,
        referenceId: transferId,
        idempotencyKey: `physical-store:${transferId}`,
      },
    });

    const reorderPoint = item.seasonalThresholds[0]?.minStockLevel ?? item.defaultReorderPoint;
    const stockChangedEvent: Extract<WarehouseEvent, { event_type: 'stock.level_changed' }> = {
      event_id: randomUUID(),
      event_type: RoutingKey.STOCK_LEVEL_CHANGED,
      event_version: 1,
      occurred_at: now.toISOString(),
      producer: 'WAREHOUSE',
      correlation_id: transferId,
      data: {
        sku: updated.sku,
        product_name: updated.productName,
        quantity_on_hand: updated.quantityOnHand,
        quantity_reserved: quantityReserved,
        quantity_available: Math.max(0, updated.quantityOnHand - quantityReserved),
        reorder_point: reorderPoint,
        physical_store_stock: updated.physicalStoreStock,
        quantity_delta: -moved,
      },
    };

    await enqueueOutboxEvent(tx, stockChangedEvent);

    return {
      sku,
      moved,
      physicalStoreStock: updated.physicalStoreStock,
      warehouseQuantityOnHand: updated.quantityOnHand,
    };
  });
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
  // 1. Physical store has highest priority over webshop orders
  const storeTransfers = await restockPhysicalStoreAll(db);

  // 2. B2B priority orders next, then B2C, FIFO by occurred_at within each tier
  const sortedOrders = waitingOrders
    .map((event, index) => ({ event, index }))
    .sort((a, b) => {
      if (a.event.data.is_priority !== b.event.data.is_priority) {
        return a.event.data.is_priority ? -1 : 1;
      }
      const timeDiff = Date.parse(a.event.occurred_at) - Date.parse(b.event.occurred_at);
      return timeDiff !== 0 ? timeDiff : a.index - b.index;
    })
    .map(({ event }) => event);

  const orderResults: PriorityAllocationResult['orderResults'] = [];
  for (const order of sortedOrders) {
    const result = await reserveOrder(order, db);
    orderResults.push({
      orderId: order.data.order_id,
      isPriority: order.data.is_priority,
      result,
    });
  }

  return { storeTransfers, orderResults };
}

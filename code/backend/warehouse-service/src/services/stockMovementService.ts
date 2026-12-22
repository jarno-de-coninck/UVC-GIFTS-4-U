import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  MovementType,
  ReservationStatus,
  type Prisma,
  type PrismaClient,
} from '../generated/prisma/client.js';
import { prisma } from '../lib/prisma.js';
import { BusinessRuleError, NotFoundError, ValidationError } from '../lib/errors.js';
import type { PaginationParams } from '../lib/pagination.js';
import { enqueueOutboxEvent } from '../messaging/OutboxRelay.js';
import type { WarehouseEvent } from '../messaging/schemas.js';
import { RoutingKey } from '../messaging/topology.js';
import { checkAndOrderRestockInTx } from './restockService.js';
import { reserveWaitingOrders } from './priorityReservationService.js';
import { restockPhysicalStoreAll } from './physicalStoreService.js';

const uuidSchema = z.uuid();

export interface StockMovementDto {
  movement_id: string;
  sku: string;
  movement_type: MovementType;
  quantity_delta: number;
  reference_id: string;
  reason: string;
  created_at: string;
}

export interface StockMovementListResponse {
  data: StockMovementDto[];
  page: number;
  page_size: number;
  total: number;
}

export interface ApplyStockMovementInput {
  sku: string;
  movementType: MovementType;
  quantityDelta: number;
  referenceId: string;
  idempotencyKey: string;
}

export interface ApplyStockMovementResult {
  applied: boolean;
  movement: StockMovementDto;
  quantity_on_hand: number;
}

const MOVEMENT_REASON_LABELS: Record<MovementType, string> = {
  [MovementType.RESTOCK_RECEIPT]: 'Restock delivery',
  [MovementType.ORDER_RESERVATION]: 'Shipped to PRINTZ',
  [MovementType.RETURN_RECEIPT]: 'Return received',
  [MovementType.PHYSICAL_STORE_RESTOCK]: 'Physical store restock',
  [MovementType.ADJUSTMENT]: 'Stock adjustment',
};

function formatReason(movementType: MovementType, referenceId: string): string {
  return `${MOVEMENT_REASON_LABELS[movementType]} (${referenceId})`;
}

type StockMovementRow = {
  movementId: string;
  sku: string;
  movementType: MovementType;
  quantityDelta: number;
  referenceId: string;
  createdAt: Date;
};

function toMovementDto(row: StockMovementRow): StockMovementDto {
  return {
    movement_id: row.movementId,
    sku: row.sku,
    movement_type: row.movementType,
    quantity_delta: row.quantityDelta,
    reference_id: row.referenceId,
    reason: formatReason(row.movementType, row.referenceId),
    created_at: row.createdAt.toISOString(),
  };
}

function assertPositiveInteger(quantity: number, label: string): void {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new ValidationError(`${label} must be a positive integer.`);
  }
}

function toCorrelationId(referenceId: string): string {
  return uuidSchema.safeParse(referenceId).success ? referenceId : randomUUID();
}

async function applyStockMovementInTx(
  tx: Prisma.TransactionClient,
  input: ApplyStockMovementInput,
  beforeOutbox?: (tx: Prisma.TransactionClient) => Promise<void>,
): Promise<ApplyStockMovementResult> {
  const existing = await tx.stockMovement.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
  });

  if (existing) {
    const currentItem = await tx.inventoryItem.findUniqueOrThrow({
      where: { sku: existing.sku },
      select: { quantityOnHand: true },
    });

    return {
      applied: false,
      movement: toMovementDto(existing),
      quantity_on_hand: currentItem.quantityOnHand,
    };
  }

  const item = await tx.inventoryItem.findUnique({
    where: { sku: input.sku },
    select: { sku: true, quantityOnHand: true },
  });

  if (!item) {
    throw new NotFoundError(`Inventory item '${input.sku}' not found.`);
  }

  if (item.quantityOnHand + input.quantityDelta < 0) {
    const reason = `Refused stock movement for '${input.sku}' (${input.movementType}, delta ${input.quantityDelta}): only ${item.quantityOnHand} on hand (ref ${input.referenceId}).`;
    console.warn(reason);
    throw new BusinessRuleError(reason);
  }

  await tx.inventoryItem.update({
    where: { sku: input.sku },
    data: { quantityOnHand: { increment: input.quantityDelta } },
  });

  const movement = await tx.stockMovement.create({
    data: {
      sku: input.sku,
      movementType: input.movementType,
      quantityDelta: input.quantityDelta,
      referenceId: input.referenceId,
      idempotencyKey: input.idempotencyKey,
    },
  });

  if (beforeOutbox) {
    await beforeOutbox(tx);
  }

  const now = new Date();
  const snapshot = await tx.inventoryItem.findUniqueOrThrow({
    where: { sku: input.sku },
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
  if (input.quantityDelta < 0 && snapshot.quantityOnHand < quantityReserved) {
    const reason = `Refused stock movement for '${input.sku}' (${input.movementType}, delta ${input.quantityDelta}): ${quantityReserved} units are actively reserved (ref ${input.referenceId}).`;
    console.warn(reason);
    throw new BusinessRuleError(reason);
  }
  const quantityAvailable = Math.max(0, snapshot.quantityOnHand - quantityReserved);
  const reorderPoint = snapshot.seasonalThresholds[0]?.minStockLevel ?? snapshot.defaultReorderPoint;

  const stockChangedEvent: Extract<WarehouseEvent, { event_type: 'stock.level_changed' }> = {
    event_id: randomUUID(),
    event_type: RoutingKey.STOCK_LEVEL_CHANGED,
    event_version: 1,
    occurred_at: now.toISOString(),
    producer: 'WAREHOUSE',
    correlation_id: toCorrelationId(input.referenceId),
    data: {
      sku: snapshot.sku,
      product_name: snapshot.productName,
      quantity_on_hand: snapshot.quantityOnHand,
      quantity_reserved: quantityReserved,
      quantity_available: quantityAvailable,
      reorder_point: reorderPoint,
      physical_store_stock: snapshot.physicalStoreStock,
      quantity_delta: input.quantityDelta,
    },
  };

  await enqueueOutboxEvent(tx, stockChangedEvent);

  if (input.quantityDelta < 0) {
    await checkAndOrderRestockInTx(tx, input.sku, { now });
  }

  return {
    applied: true,
    movement: toMovementDto(movement),
    quantity_on_hand: snapshot.quantityOnHand,
  };
}

export async function applyStockMovement(
  input: ApplyStockMovementInput,
  db: PrismaClient = prisma,
): Promise<ApplyStockMovementResult> {
  if (!Number.isInteger(input.quantityDelta) || input.quantityDelta === 0) {
    throw new ValidationError('quantityDelta must be a non-zero integer.');
  }

  const result = await db.$transaction((tx) => applyStockMovementInTx(tx, input));
  if (result.applied && input.quantityDelta > 0) {
    await restockPhysicalStoreAll(db);
    await reserveWaitingOrders(db);
  }
  return result;
}

export function recordRestockDelivery(
  params: { sku: string; quantity: number; restockOrderId: string; idempotencyKey: string },
  db: PrismaClient = prisma,
): Promise<ApplyStockMovementResult> {
  assertPositiveInteger(params.quantity, 'quantity');
  return applyStockMovement(
    {
      sku: params.sku,
      movementType: MovementType.RESTOCK_RECEIPT,
      quantityDelta: params.quantity,
      referenceId: params.restockOrderId,
      idempotencyKey: params.idempotencyKey,
    },
    db,
  );
}

export function recordBlanksShipped(
  params: { sku: string; quantity: number; orderId: string; idempotencyKey: string },
  db: PrismaClient = prisma,
): Promise<ApplyStockMovementResult> {
  assertPositiveInteger(params.quantity, 'quantity');
  return db.$transaction((tx) =>
    applyStockMovementInTx(
      tx,
      {
        sku: params.sku,
        movementType: MovementType.ORDER_RESERVATION,
        quantityDelta: -params.quantity,
        referenceId: params.orderId,
        idempotencyKey: params.idempotencyKey,
      },
      async (innerTx) => {
        await innerTx.stockReservation.updateMany({
          where: {
            orderId: params.orderId,
            sku: params.sku,
            status: ReservationStatus.ACTIVE,
          },
          data: { status: ReservationStatus.DISPATCHED },
        });
      },
    ),
  );
}

export function recordPhysicalStoreRestock(
  params: { sku: string; quantity: number; transferId: string; idempotencyKey: string },
  db: PrismaClient = prisma,
): Promise<ApplyStockMovementResult> {
  assertPositiveInteger(params.quantity, 'quantity');
  return db.$transaction((tx) =>
    applyStockMovementInTx(
      tx,
      {
        sku: params.sku,
        movementType: MovementType.PHYSICAL_STORE_RESTOCK,
        quantityDelta: -params.quantity,
        referenceId: params.transferId,
        idempotencyKey: params.idempotencyKey,
      },
      async (innerTx) => {
        await innerTx.inventoryItem.update({
          where: { sku: params.sku },
          data: { physicalStoreStock: { increment: params.quantity } },
        });
      },
    ),
  );
}

export function recordReturnReceipt(
  params: { sku: string; quantity: number; returnId: string; idempotencyKey: string },
  db: PrismaClient = prisma,
): Promise<ApplyStockMovementResult> {
  assertPositiveInteger(params.quantity, 'quantity');
  return applyStockMovement(
    {
      sku: params.sku,
      movementType: MovementType.RETURN_RECEIPT,
      quantityDelta: params.quantity,
      referenceId: params.returnId,
      idempotencyKey: params.idempotencyKey,
    },
    db,
  );
}

export async function listStockMovements(
  sku: string,
  { page, pageSize }: PaginationParams,
  db: PrismaClient = prisma,
): Promise<StockMovementListResponse> {
  const item = await db.inventoryItem.findUnique({
    where: { sku },
    select: { sku: true },
  });

  if (!item) {
    throw new NotFoundError(`Inventory item '${sku}' not found.`);
  }

  const [rows, total] = await Promise.all([
    db.stockMovement.findMany({
      where: { sku },
      orderBy: [{ createdAt: 'desc' }, { movementId: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.stockMovement.count({ where: { sku } }),
  ]);

  return {
    data: rows.map(toMovementDto),
    page,
    page_size: pageSize,
    total,
  };
}

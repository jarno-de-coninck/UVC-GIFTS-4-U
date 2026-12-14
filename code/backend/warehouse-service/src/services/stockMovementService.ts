import {
  MovementType,
  ReservationStatus,
  type Prisma,
  type PrismaClient,
} from '../generated/prisma/client.js';
import { prisma } from '../lib/prisma.js';
import { BusinessRuleError, NotFoundError, ValidationError } from '../lib/errors.js';
import type { PaginationParams } from '../lib/pagination.js';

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

async function applyStockMovementInTx(
  tx: Prisma.TransactionClient,
  input: ApplyStockMovementInput,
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

  const updatedItem = await tx.inventoryItem.update({
    where: { sku: input.sku },
    data: { quantityOnHand: { increment: input.quantityDelta } },
    select: { quantityOnHand: true },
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

  return {
    applied: true,
    movement: toMovementDto(movement),
    quantity_on_hand: updatedItem.quantityOnHand,
  };
}

export async function applyStockMovement(
  input: ApplyStockMovementInput,
  db: PrismaClient = prisma,
): Promise<ApplyStockMovementResult> {
  if (!Number.isInteger(input.quantityDelta) || input.quantityDelta === 0) {
    throw new ValidationError('quantityDelta must be a non-zero integer.');
  }

  return db.$transaction((tx) => applyStockMovementInTx(tx, input));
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
  return db.$transaction(async (tx) => {
    const result = await applyStockMovementInTx(tx, {
      sku: params.sku,
      movementType: MovementType.ORDER_RESERVATION,
      quantityDelta: -params.quantity,
      referenceId: params.orderId,
      idempotencyKey: params.idempotencyKey,
    });

    if (result.applied) {
      await tx.stockReservation.updateMany({
        where: {
          orderId: params.orderId,
          sku: params.sku,
          status: ReservationStatus.ACTIVE,
        },
        data: { status: ReservationStatus.DISPATCHED },
      });
    }

    return result;
  });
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

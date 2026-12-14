import { ReservationStatus } from '../generated/prisma/client.js';
import { prisma } from '../lib/prisma.js';
import { NotFoundError } from '../lib/errors.js';
import type { PaginationParams } from '../lib/pagination.js';

export interface InventoryItemDto {
  sku: string;
  product_name: string;
  quantity_on_hand: number;
  quantity_reserved: number;
  quantity_available: number;
  reorder_point: number;
  is_below_reorder_point: boolean;
  default_reorder_point: number;
  default_batch_size: number;
  physical_store_stock: number;
  physical_store_min_stock: number;
  updated_at: string;
}

export interface InventoryListResponse {
  data: InventoryItemDto[];
  page: number;
  page_size: number;
  total: number;
}

type InventoryRow = {
  sku: string;
  productName: string;
  quantityOnHand: number;
  defaultReorderPoint: number;
  defaultBatchSize: number;
  physicalStoreStock: number;
  physicalStoreMinStock: number;
  updatedAt: Date;
  stockReservations: { quantity: number }[];
  seasonalThresholds: { minStockLevel: number }[];
};

function toInventoryDto(item: InventoryRow): InventoryItemDto {
  const quantityReserved = item.stockReservations.reduce((sum, r) => sum + r.quantity, 0);
  const quantityAvailable = Math.max(0, item.quantityOnHand - quantityReserved);
  const activeSeasonal = item.seasonalThresholds[0]?.minStockLevel;
  const reorderPoint = activeSeasonal ?? item.defaultReorderPoint;

  return {
    sku: item.sku,
    product_name: item.productName,
    quantity_on_hand: item.quantityOnHand,
    quantity_reserved: quantityReserved,
    quantity_available: quantityAvailable,
    reorder_point: reorderPoint,
    is_below_reorder_point: quantityAvailable < reorderPoint,
    default_reorder_point: item.defaultReorderPoint,
    default_batch_size: item.defaultBatchSize,
    physical_store_stock: item.physicalStoreStock,
    physical_store_min_stock: item.physicalStoreMinStock,
    updated_at: item.updatedAt.toISOString(),
  };
}

function buildInclude(now: Date) {
  return {
    stockReservations: {
      where: { status: ReservationStatus.ACTIVE },
      select: { quantity: true },
    },
    seasonalThresholds: {
      where: { startDate: { lte: now }, endDate: { gte: now } },
      orderBy: { minStockLevel: 'desc' as const },
      take: 1,
      select: { minStockLevel: true },
    },
  };
}

export async function listInventory(
  { page, pageSize }: PaginationParams,
  now: Date = new Date(),
): Promise<InventoryListResponse> {
  const [items, total] = await Promise.all([
    prisma.inventoryItem.findMany({
      orderBy: { sku: 'asc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: buildInclude(now),
    }),
    prisma.inventoryItem.count(),
  ]);

  return {
    data: items.map(toInventoryDto),
    page,
    page_size: pageSize,
    total,
  };
}

export async function getInventoryBySku(sku: string, now: Date = new Date()): Promise<InventoryItemDto> {
  const item = await prisma.inventoryItem.findUnique({
    where: { sku },
    include: buildInclude(now),
  });

  if (!item) {
    throw new NotFoundError(`Inventory item '${sku}' not found.`);
  }

  return toInventoryDto(item);
}

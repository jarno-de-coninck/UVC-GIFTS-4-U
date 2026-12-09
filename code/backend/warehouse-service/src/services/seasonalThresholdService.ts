import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { ConflictError, NotFoundError, ValidationError } from '../lib/errors.js';
import type { PaginationParams } from '../lib/pagination.js';

export interface SeasonalThresholdDto {
  threshold_id: string;
  sku: string;
  label: string;
  min_stock_level: number;
  batch_size: number;
  start_date: string;
  end_date: string;
}

export interface SeasonalThresholdListResponse {
  data: SeasonalThresholdDto[];
  page: number;
  page_size: number;
  total: number;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isValidCalendarDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const dateField = z.string().refine(isValidCalendarDate, {
  message: 'Must be a valid date in YYYY-MM-DD format.',
});

const SeasonalThresholdBody = z
  .object({
    sku: z.string().trim().min(1, 'sku is required.'),
    label: z.string().trim().min(1, 'label is required.'),
    min_stock_level: z.int().min(0, 'min_stock_level must be 0 or higher.'),
    batch_size: z.int().min(1, 'batch_size must be 1 or higher.'),
    start_date: dateField,
    end_date: dateField,
  })
  .refine((body) => body.end_date > body.start_date, {
    message: 'end_date must be after start_date.',
    path: ['end_date'],
  });

type SeasonalThresholdRow = {
  thresholdId: string;
  sku: string;
  label: string;
  minStockLevel: number;
  batchSize: number;
  startDate: Date;
  endDate: Date;
};

function toDto(row: SeasonalThresholdRow): SeasonalThresholdDto {
  return {
    threshold_id: row.thresholdId,
    sku: row.sku,
    label: row.label,
    min_stock_level: row.minStockLevel,
    batch_size: row.batchSize,
    start_date: row.startDate.toISOString().slice(0, 10),
    end_date: row.endDate.toISOString().slice(0, 10),
  };
}

function parseBody(body: unknown) {
  const result = SeasonalThresholdBody.safeParse(body);
  if (!result.success) {
    const firstIssue = result.error.issues[0];
    throw new ValidationError(firstIssue?.message ?? 'Invalid seasonal threshold payload.');
  }

  return {
    sku: result.data.sku,
    label: result.data.label,
    minStockLevel: result.data.min_stock_level,
    batchSize: result.data.batch_size,
    startDate: new Date(`${result.data.start_date}T00:00:00.000Z`),
    endDate: new Date(`${result.data.end_date}T23:59:59.999Z`),
  };
}

export async function listSeasonalThresholds({
  page,
  pageSize,
}: PaginationParams): Promise<SeasonalThresholdListResponse> {
  const [rows, total] = await Promise.all([
    prisma.seasonalThreshold.findMany({
      orderBy: [{ startDate: 'asc' }, { sku: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.seasonalThreshold.count(),
  ]);

  return {
    data: rows.map(toDto),
    page,
    page_size: pageSize,
    total,
  };
}

export async function createSeasonalThreshold(body: unknown): Promise<SeasonalThresholdDto> {
  const data = parseBody(body);

  return prisma.$transaction(async (tx) => {
    const item = await tx.inventoryItem.findUnique({
      where: { sku: data.sku },
      select: { sku: true },
    });
    if (!item) {
      throw new NotFoundError(`Inventory item '${data.sku}' not found.`);
    }

    const overlapping = await tx.seasonalThreshold.findFirst({
      where: {
        sku: data.sku,
        startDate: { lte: data.endDate },
        endDate: { gte: data.startDate },
      },
      select: { thresholdId: true, label: true },
    });
    if (overlapping) {
      throw new ConflictError(
        `Seasonal threshold overlaps with '${overlapping.label}' for SKU '${data.sku}'.`,
      );
    }

    const created = await tx.seasonalThreshold.create({ data });
    return toDto(created);
  });
}

export async function updateSeasonalThreshold(
  thresholdId: string,
  body: unknown,
): Promise<SeasonalThresholdDto> {
  const data = parseBody(body);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.seasonalThreshold.findUnique({
      where: { thresholdId },
      select: { thresholdId: true },
    });
    if (!existing) {
      throw new NotFoundError(`Seasonal threshold '${thresholdId}' not found.`);
    }

    const item = await tx.inventoryItem.findUnique({
      where: { sku: data.sku },
      select: { sku: true },
    });
    if (!item) {
      throw new NotFoundError(`Inventory item '${data.sku}' not found.`);
    }

    const overlapping = await tx.seasonalThreshold.findFirst({
      where: {
        sku: data.sku,
        thresholdId: { not: thresholdId },
        startDate: { lte: data.endDate },
        endDate: { gte: data.startDate },
      },
      select: { thresholdId: true, label: true },
    });
    if (overlapping) {
      throw new ConflictError(
        `Seasonal threshold overlaps with '${overlapping.label}' for SKU '${data.sku}'.`,
      );
    }

    const updated = await tx.seasonalThreshold.update({
      where: { thresholdId },
      data,
    });
    return toDto(updated);
  });
}

export async function deleteSeasonalThreshold(thresholdId: string): Promise<void> {
  const existing = await prisma.seasonalThreshold.findUnique({
    where: { thresholdId },
    select: { thresholdId: true },
  });
  if (!existing) {
    throw new NotFoundError(`Seasonal threshold '${thresholdId}' not found.`);
  }

  await prisma.seasonalThreshold.delete({ where: { thresholdId } });
}

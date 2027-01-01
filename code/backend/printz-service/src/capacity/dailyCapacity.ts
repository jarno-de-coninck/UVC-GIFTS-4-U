/**
 * The daily print capacity of PRINTZ (US-PZ-06): how many print jobs it can
 * print on a day, and on which day a new print job is planned.
 *
 * @module capacity/dailyCapacity
 */
import { z } from 'zod';
import type { DailyCapacity, Prisma, PrismaClient } from '../generated/prisma/client.js';

/** How many print jobs PRINTZ can print on a day, unless set otherwise; the same as in prisma/seed.ts. */
export const DEFAULT_MAX_JOBS_PER_DAY = 50;

/** How many days from today a new print job is planned at the latest. */
export const PLANNING_HORIZON_DAYS = 366;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** A `capacity_date` in a path: a real calendar date as `YYYY-MM-DD`. */
export const CapacityDate = z.iso.date();

/** The body of `PUT /capacity/{capacity_date}` (products/api-specification.md). */
export const SetCapacityRequest = z.object({
  /** How many print jobs PRINTZ can print on the day; 0 means it prints nothing that day. */
  max_jobs_per_day: z.int().min(0),
});

export type SetCapacityRequest = z.infer<typeof SetCapacityRequest>;

/** A `DAILY_CAPACITY` row with the number of print jobs planned on its day. */
type DailyCapacityWithCount = DailyCapacity & { _count: { printJobs: number } };

/**
 * Returns midnight UTC of the day of `date`, the same as `capacity_date` in the schema.
 *
 * @param date - Any moment of the day.
 */
export function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

/**
 * Turns a database row into the DailyCapacity the API returns: the
 * `DAILY_CAPACITY` columns in `snake_case` with `planned_jobs`, the number of
 * print jobs planned on the day. `capacity_date` is a date, `YYYY-MM-DD`.
 *
 * @param capacity - The row with the count of its print jobs.
 */
export function toDailyCapacityResource(capacity: DailyCapacityWithCount) {
  return {
    capacity_date: capacity.capacityDate.toISOString().slice(0, 10),
    max_jobs_per_day: capacity.maxJobsPerDay,
    planned_jobs: capacity._count.printJobs,
    updated_at: capacity.updatedAt.toISOString(),
  };
}

/**
 * Lists the capacity of today and every later day that has one, earliest
 * first, with the number of planned print jobs (US-PZ-06).
 *
 * @param db - Prisma client of the PRINTZ database.
 * @param now - Today; tests pass a fixed date.
 */
export async function listDailyCapacity(db: PrismaClient, now = new Date()) {
  const capacities = await db.dailyCapacity.findMany({
    where: { capacityDate: { gte: startOfUtcDay(now) } },
    orderBy: { capacityDate: 'asc' },
    include: { _count: { select: { printJobs: true } } },
  });
  return capacities.map(toDailyCapacityResource);
}

/**
 * Sets the capacity of one day, or creates it when the day has none yet
 * (US-PZ-06 AC1). Print jobs that are already planned on the day keep their
 * date, also when the new capacity is lower.
 *
 * @param db - Prisma client of the PRINTZ database.
 * @param capacityDate - The day as `YYYY-MM-DD`, already checked with {@link CapacityDate}.
 * @param request - The new capacity.
 */
export async function setDailyCapacity(db: PrismaClient, capacityDate: string, { max_jobs_per_day: maxJobsPerDay }: SetCapacityRequest) {
  const day = new Date(`${capacityDate}T00:00:00.000Z`);
  const capacity = await db.dailyCapacity.upsert({
    where: { capacityDate: day },
    update: { maxJobsPerDay },
    create: { capacityDate: day, maxJobsPerDay },
    include: { _count: { select: { printJobs: true } } },
  });
  return toDailyCapacityResource(capacity);
}

/**
 * Finds the day a new print job is planned on (US-PZ-06 AC2): the first day
 * from today on which fewer jobs are planned than its capacity. A day without
 * a capacity gets {@link DEFAULT_MAX_JOBS_PER_DAY}, saved right away, because
 * `scheduled_date` must point to a `DAILY_CAPACITY` row.
 *
 * Run it in the transaction that creates the job, so the job is counted before
 * the next one is planned.
 *
 * @param tx - The transaction that creates the print job.
 * @param now - When the print job arrives.
 * @returns The day at midnight UTC, or `null` when no day within
 *   {@link PLANNING_HORIZON_DAYS} has room: the job is then saved unplanned.
 */
export async function findScheduledDate(tx: Prisma.TransactionClient, now = new Date()): Promise<Date | null> {
  const today = startOfUtcDay(now).getTime();

  for (let day = 0; day < PLANNING_HORIZON_DAYS; day++) {
    const capacityDate = new Date(today + day * MS_PER_DAY);
    const capacity = await tx.dailyCapacity.upsert({
      where: { capacityDate },
      update: {},
      create: { capacityDate, maxJobsPerDay: DEFAULT_MAX_JOBS_PER_DAY },
      include: { _count: { select: { printJobs: true } } },
    });
    if (capacity._count.printJobs < capacity.maxJobsPerDay) {
      return capacityDate;
    }
  }
  return null;
}

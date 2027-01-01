/**
 * Seeds the PRINTZ database with a default daily print capacity (US-PZ-15 AC3).
 *
 * `DAILY_CAPACITY` has one row per day, so the seed gives today and the coming
 * days a default `max_jobs_per_day`. It only creates missing days: a capacity
 * that was already set is never overwritten, so the seed is safe to run on
 * every container start.
 *
 * Run it with `npm run prisma:seed`, or in Docker with `SEED_DATABASE=true`.
 *
 * @module prisma/seed
 */
import 'dotenv/config';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';

/**
 * How many print jobs PRINTZ can handle on a day, unless set otherwise.
 *
 * The same as `DEFAULT_MAX_JOBS_PER_DAY` in src/capacity/dailyCapacity.ts, which
 * a new print job uses for a day without a capacity (US-PZ-06). It is not
 * imported from there, because the Docker image only ships `src/generated` for
 * the seed; tests/prisma/seed.test.ts checks the two are equal.
 */
export const DEFAULT_MAX_JOBS_PER_DAY = 50;

/** How many days get a default capacity: today and the 30 days after it. */
export const SEEDED_DAYS = 31;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Returns the dates that get a default capacity, starting with the day of `from`.
 * Every date is midnight UTC, the same as `capacity_date` in the schema.
 *
 * @param from - The first day; defaults to now.
 */
export function defaultCapacityDates(from: Date = new Date()): Date[] {
  const firstDay = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate());
  return Array.from({ length: SEEDED_DAYS }, (_, day) => new Date(firstDay + day * MS_PER_DAY));
}

/**
 * Gives every day from {@link defaultCapacityDates} the default capacity,
 * leaving days that already have a capacity alone.
 *
 * @param prisma - The client to seed with.
 * @param from - The first day; defaults to now. Tests pass a fixed date.
 */
export async function seedDailyCapacity(prisma: PrismaClient, from: Date = new Date()): Promise<void> {
  for (const capacityDate of defaultCapacityDates(from)) {
    await prisma.dailyCapacity.upsert({
      where: { capacityDate },
      update: {},
      create: { capacityDate, maxJobsPerDay: DEFAULT_MAX_JOBS_PER_DAY },
    });
  }
}

/** Connects to the database in `DATABASE_URL`, seeds it and disconnects. */
async function main(): Promise<void> {
  const adapter = new PrismaBetterSqlite3({
    url: process.env.DATABASE_URL || 'file:./data/database.sqlite',
  });
  const prisma = new PrismaClient({ adapter });

  try {
    console.log('Seeding PRINTZ daily capacity...');
    await seedDailyCapacity(prisma);
    console.log(`Seeded ${SEEDED_DAYS} days with a default capacity of ${DEFAULT_MAX_JOBS_PER_DAY} jobs.`);
  } finally {
    await prisma.$disconnect();
  }
}

// Only seed when run as a script, not when a test imports this file
const isDirectRun =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (isDirectRun) {
  main().catch((err) => {
    console.error('PRINTZ seed failed:', err);
    process.exit(1);
  });
}

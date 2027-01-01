/**
 * Integration tests for the PRINTZ seed (US-PZ-15 AC3), on a real migrated SQLite file.
 *
 * @module tests/prisma/seed
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import {
  DEFAULT_MAX_JOBS_PER_DAY,
  SEEDED_DAYS,
  defaultCapacityDates,
  seedDailyCapacity,
} from '../../prisma/seed.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { DEFAULT_MAX_JOBS_PER_DAY as PLANNING_DEFAULT } from '../../src/capacity/dailyCapacity.js';

let prisma: PrismaClient;

/** A fixed "now" in the afternoon, so the tests don't depend on the real date. */
const NOW = new Date('2026-12-10T15:30:00Z');
const TODAY = new Date('2026-12-10T00:00:00Z');

beforeAll(async () => {
  createTestDatabase('test-seed');
  // Imported after createTestDatabase, because prisma.ts reads DATABASE_URL when it loads
  const mod = await import('../../src/lib/prisma.js');
  prisma = mod.prisma;
});

beforeEach(async () => {
  await prisma.dailyCapacity.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('DEFAULT_MAX_JOBS_PER_DAY', () => {
  it('is the same default as when a print job is planned on a day without a capacity (US-PZ-06)', () => {
    expect(DEFAULT_MAX_JOBS_PER_DAY).toBe(PLANNING_DEFAULT);
  });
});

describe('defaultCapacityDates', () => {
  it('starts at midnight UTC of today and returns one date per day', () => {
    const dates = defaultCapacityDates(NOW);

    expect(dates).toHaveLength(SEEDED_DAYS);
    expect(dates[0]).toEqual(TODAY);
    expect(dates[1]).toEqual(new Date('2026-12-11T00:00:00Z'));
    expect(dates[SEEDED_DAYS - 1]).toEqual(new Date('2027-01-09T00:00:00Z'));
  });
});

describe('PRINTZ database seed', () => {
  it('gives today and the coming days the default capacity on an empty database', async () => {
    await seedDailyCapacity(prisma, NOW);

    const days = await prisma.dailyCapacity.findMany({ orderBy: { capacityDate: 'asc' } });

    expect(days).toHaveLength(SEEDED_DAYS);
    expect(days[0]?.capacityDate).toEqual(TODAY);
    for (const day of days) {
      expect(day.maxJobsPerDay).toBe(DEFAULT_MAX_JOBS_PER_DAY);
    }
  });

  it('does not create duplicate days when it runs twice', async () => {
    await seedDailyCapacity(prisma, NOW);
    await seedDailyCapacity(prisma, NOW);

    expect(await prisma.dailyCapacity.count()).toBe(SEEDED_DAYS);
  });

  it('does not overwrite a capacity that was already set', async () => {
    await prisma.dailyCapacity.create({ data: { capacityDate: TODAY, maxJobsPerDay: 10 } });

    await seedDailyCapacity(prisma, NOW);

    const today = await prisma.dailyCapacity.findUnique({ where: { capacityDate: TODAY } });
    expect(today?.maxJobsPerDay).toBe(10);
    expect(await prisma.dailyCapacity.count()).toBe(SEEDED_DAYS);
  });

  it('only adds the new days when it runs again on a later day', async () => {
    await seedDailyCapacity(prisma, NOW);
    await seedDailyCapacity(prisma, new Date('2026-12-11T09:00:00Z'));

    expect(await prisma.dailyCapacity.count()).toBe(SEEDED_DAYS + 1);
  });
});

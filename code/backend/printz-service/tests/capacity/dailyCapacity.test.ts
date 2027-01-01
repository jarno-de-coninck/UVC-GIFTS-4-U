/**
 * Tests for the daily print capacity (US-PZ-06 AC1 + AC2), on a real migrated
 * SQLite test database.
 *
 * @module tests/capacity/dailyCapacity
 */
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import {
  DEFAULT_MAX_JOBS_PER_DAY,
  PLANNING_HORIZON_DAYS,
  findScheduledDate,
  listDailyCapacity,
  setDailyCapacity,
  startOfUtcDay,
} from '../../src/capacity/dailyCapacity.js';
import { printRequested } from '../messaging/fixtures.js';

let prisma: PrismaClient;

/** A fixed "now" in the afternoon, so the tests don't depend on the real date. */
const NOW = new Date('2026-12-10T15:30:00Z');
const TODAY = new Date('2026-12-10T00:00:00Z');
const TOMORROW = new Date('2026-12-11T00:00:00Z');
const DAY_AFTER_TOMORROW = new Date('2026-12-12T00:00:00Z');

/** Adds `count` print jobs planned on `day`, the way the consumer saves them. */
const planJobs = async (day: Date, count: number) => {
  const { data } = printRequested();
  for (let i = 0; i < count; i++) {
    await prisma.printJob.create({
      data: {
        printJobId: randomUUID(),
        orderId: randomUUID(),
        orderNumber: data.order_number,
        shipToStreet: data.ship_to.street,
        shipToPostalCode: data.ship_to.postal_code,
        shipToCity: data.ship_to.city,
        shipToCountry: data.ship_to.country,
        status: 'QUEUED',
        scheduledDate: day,
        expectedReadyDate: new Date(data.required_ready_date),
      },
    });
  }
};

const setCapacity = (capacityDate: Date, maxJobsPerDay: number) =>
  prisma.dailyCapacity.create({ data: { capacityDate, maxJobsPerDay } });

const schedule = () => prisma.$transaction((tx) => findScheduledDate(tx, NOW));

beforeAll(async () => {
  createTestDatabase('test-daily-capacity');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
});

beforeEach(async () => {
  await prisma.printJobItem.deleteMany();
  await prisma.printJob.deleteMany();
  await prisma.dailyCapacity.deleteMany();
});

afterEach(() => {
  jest.useRealTimers();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('startOfUtcDay', () => {
  it('returns midnight UTC of the same day', () => {
    expect(startOfUtcDay(NOW)).toEqual(TODAY);
    expect(startOfUtcDay(new Date('2026-12-10T23:59:59.999Z'))).toEqual(TODAY);
  });
});

describe('findScheduledDate (US-PZ-06 AC2)', () => {
  it('plans a job today when today has free capacity', async () => {
    await setCapacity(TODAY, 2);
    await planJobs(TODAY, 1);

    expect(await schedule()).toEqual(TODAY);
  });

  it('plans a job on the next day with free capacity when today is full', async () => {
    await setCapacity(TODAY, 2);
    await planJobs(TODAY, 2);
    await setCapacity(TOMORROW, 1);
    await planJobs(TOMORROW, 1);
    await setCapacity(DAY_AFTER_TOMORROW, 1);

    expect(await schedule()).toEqual(DAY_AFTER_TOMORROW);
  });

  it('skips a day with a capacity of 0', async () => {
    await setCapacity(TODAY, 0);

    expect(await schedule()).toEqual(TOMORROW);
  });

  it('gives a day without a capacity the default capacity', async () => {
    expect(await schedule()).toEqual(TODAY);

    expect(await prisma.dailyCapacity.findUnique({ where: { capacityDate: TODAY } })).toMatchObject({
      maxJobsPerDay: DEFAULT_MAX_JOBS_PER_DAY,
    });
  });

  it('never plans a job on a day before today', async () => {
    await setCapacity(new Date('2026-12-09T00:00:00Z'), 10);

    expect(await schedule()).toEqual(TODAY);
  });

  it('returns null when every day within the planning horizon is full', async () => {
    const MS_PER_DAY = 24 * 60 * 60 * 1000;
    await prisma.dailyCapacity.createMany({
      data: Array.from({ length: PLANNING_HORIZON_DAYS }, (_, day) => ({
        capacityDate: new Date(TODAY.getTime() + day * MS_PER_DAY),
        maxJobsPerDay: 0,
      })),
    });

    expect(await schedule()).toBeNull();
  });
});

describe('listDailyCapacity', () => {
  it('lists today and later days, earliest first, with the planned jobs', async () => {
    await setCapacity(new Date('2026-12-09T00:00:00Z'), 10);
    await setCapacity(TOMORROW, 5);
    await setCapacity(TODAY, 3);
    await planJobs(TODAY, 2);

    const capacities = await listDailyCapacity(prisma, NOW);

    expect(capacities).toEqual([
      { capacity_date: '2026-12-10', max_jobs_per_day: 3, planned_jobs: 2, updated_at: expect.any(String) },
      { capacity_date: '2026-12-11', max_jobs_per_day: 5, planned_jobs: 0, updated_at: expect.any(String) },
    ]);
  });
});

describe('setDailyCapacity (US-PZ-06 AC1)', () => {
  it('saves the capacity of a day that had none', async () => {
    const capacity = await setDailyCapacity(prisma, '2026-12-11', { max_jobs_per_day: 20 });

    expect(capacity).toMatchObject({ capacity_date: '2026-12-11', max_jobs_per_day: 20, planned_jobs: 0 });
    expect(await prisma.dailyCapacity.findUnique({ where: { capacityDate: TOMORROW } })).toMatchObject({
      maxJobsPerDay: 20,
    });
  });

  it('changes the capacity of a day and keeps its planned jobs', async () => {
    await setCapacity(TOMORROW, 5);
    await planJobs(TOMORROW, 3);

    const capacity = await setDailyCapacity(prisma, '2026-12-11', { max_jobs_per_day: 1 });

    expect(capacity).toMatchObject({ capacity_date: '2026-12-11', max_jobs_per_day: 1, planned_jobs: 3 });
    expect(await prisma.printJob.count({ where: { scheduledDate: TOMORROW } })).toBe(3);
  });
});

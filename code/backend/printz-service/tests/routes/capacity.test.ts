/**
 * Supertest tests for the capacity endpoints (US-PZ-06 AC1).
 *
 * Mounts the router on its own Express app with a real, migrated SQLite test
 * database, so the tests prove what the API saves in the PRINTZ database.
 *
 * @module tests/routes/capacity
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { startOfUtcDay } from '../../src/capacity/dailyCapacity.js';
import { createCapacityRouter } from '../../src/routes/capacity.js';

let prisma: PrismaClient;
let app: express.Express;

const MS_PER_DAY = 24 * 60 * 60 * 1000;
/** A day `offset` days from today, as a Date at midnight UTC and as `YYYY-MM-DD`. */
const day = (offset: number) => {
  const date = new Date(startOfUtcDay(new Date()).getTime() + offset * MS_PER_DAY);
  return { date, iso: date.toISOString().slice(0, 10) };
};

const setCapacity = (capacityDate: string, body: unknown) =>
  request(app).put(`/capacity/${capacityDate}`).send(body as object);

beforeAll(async () => {
  createTestDatabase('test-capacity-api');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
  // express.json() as in app.ts
  app = express().use(express.json()).use(createCapacityRouter(prisma));
});

beforeEach(async () => {
  await prisma.printJobItem.deleteMany();
  await prisma.printJob.deleteMany();
  await prisma.dailyCapacity.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('GET /capacity', () => {
  it('returns the capacity of today and the coming days, earliest first', async () => {
    await prisma.dailyCapacity.create({ data: { capacityDate: day(-1).date, maxJobsPerDay: 10 } });
    await prisma.dailyCapacity.create({ data: { capacityDate: day(1).date, maxJobsPerDay: 20 } });
    await prisma.dailyCapacity.create({ data: { capacityDate: day(0).date, maxJobsPerDay: 50 } });

    const res = await request(app).get('/capacity').expect(200);

    expect(res.body).toEqual([
      { capacity_date: day(0).iso, max_jobs_per_day: 50, planned_jobs: 0, updated_at: expect.any(String) },
      { capacity_date: day(1).iso, max_jobs_per_day: 20, planned_jobs: 0, updated_at: expect.any(String) },
    ]);
  });

  it('returns an empty list when no day has a capacity', async () => {
    const res = await request(app).get('/capacity').expect(200);

    expect(res.body).toEqual([]);
  });
});

describe('PUT /capacity/:capacityDate (US-PZ-06 AC1)', () => {
  it('saves the capacity of a day and returns it', async () => {
    const res = await setCapacity(day(2).iso, { max_jobs_per_day: 20 }).expect(200);

    expect(res.body).toEqual({
      capacity_date: day(2).iso,
      max_jobs_per_day: 20,
      planned_jobs: 0,
      updated_at: expect.any(String),
    });
    expect(await prisma.dailyCapacity.findUnique({ where: { capacityDate: day(2).date } })).toMatchObject({
      maxJobsPerDay: 20,
    });
  });

  it('changes the capacity of a day that already has one', async () => {
    await prisma.dailyCapacity.create({ data: { capacityDate: day(1).date, maxJobsPerDay: 50 } });

    const res = await setCapacity(day(1).iso, { max_jobs_per_day: 0 }).expect(200);

    expect(res.body).toMatchObject({ capacity_date: day(1).iso, max_jobs_per_day: 0 });
    expect(await prisma.dailyCapacity.count()).toBe(1);
  });

  it.each(['tomorrow', '2026-13-01', '2026-02-30', '2026-12-1'])('returns 400 for the date %s', async (date) => {
    const res = await setCapacity(date, { max_jobs_per_day: 20 }).expect(400);

    expect(res.body.error).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(res.body.error.message).toContain('capacity_date');
    expect(await prisma.dailyCapacity.count()).toBe(0);
  });

  it.each([
    ['a negative capacity', { max_jobs_per_day: -1 }],
    ['a capacity that is not a whole number', { max_jobs_per_day: 2.5 }],
    ['a capacity as text', { max_jobs_per_day: '20' }],
    ['no capacity', {}],
  ])('returns 400 for %s', async (_case, body) => {
    const res = await setCapacity(day(1).iso, body).expect(400);

    expect(res.body.error).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(res.body.error.message).toContain('max_jobs_per_day');
    expect(await prisma.dailyCapacity.count()).toBe(0);
  });
});

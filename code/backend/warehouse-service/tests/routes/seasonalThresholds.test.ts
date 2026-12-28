import { describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals';
import request from 'supertest';
import type { Express } from 'express';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';

describe('seasonal thresholds routes', () => {
  let prisma: PrismaClient;
  let app: Express;

  beforeAll(async () => {
    createTestDatabase('test-seasonal-thresholds');
    const prismaMod = await import('../../src/lib/prisma.js');
    const appMod = await import('../../src/app.js');
    prisma = prismaMod.prisma;
    app = appMod.app;
  });

  beforeEach(async () => {
    await prisma.seasonalThreshold.deleteMany();
    await prisma.stockReservation.deleteMany();
    await prisma.inventoryItem.deleteMany();
    const { seedInventory } = await import('../../prisma/seed.js');
    await seedInventory(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('creates, lists, updates and deletes a seasonal threshold and applies it to active inventory', async () => {
    const today = new Date();
    const start = new Date(today.getTime() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const end = new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const created = await request(app).post('/seasonal-thresholds').send({
      sku: 'MUG-WHT-330ML-001',
      label: 'Christmas 2026',
      min_stock_level: 250,
      batch_size: 400,
      start_date: start,
      end_date: end,
    });

    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      sku: 'MUG-WHT-330ML-001',
      label: 'Christmas 2026',
      min_stock_level: 250,
      batch_size: 400,
      start_date: start,
      end_date: end,
    });
    const thresholdId: string = created.body.threshold_id;

    const inv = await request(app).get('/inventory/MUG-WHT-330ML-001');
    expect(inv.status).toBe(200);
    expect(inv.body.reorder_point).toBe(250);
    expect(inv.body.is_below_reorder_point).toBe(true);

    const list = await request(app).get('/seasonal-thresholds');
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(1);
    expect(list.body.data[0].threshold_id).toBe(thresholdId);

    const updated = await request(app).put(`/seasonal-thresholds/${thresholdId}`).send({
      sku: 'MUG-WHT-330ML-001',
      label: 'Christmas Peak 2026',
      min_stock_level: 300,
      batch_size: 450,
      start_date: start,
      end_date: end,
    });
    expect(updated.status).toBe(200);
    expect(updated.body.min_stock_level).toBe(300);

    const deleted = await request(app).delete(`/seasonal-thresholds/${thresholdId}`);
    expect(deleted.status).toBe(204);

    const afterDelete = await request(app).get('/seasonal-thresholds');
    expect(afterDelete.body.total).toBe(0);
  });

  it('AC3: rejects end_date before or equal to start_date and invalid payloads with 400', async () => {
    const before = await request(app).post('/seasonal-thresholds').send({
      sku: 'MUG-WHT-330ML-001',
      label: 'Bad range',
      min_stock_level: 150,
      batch_size: 200,
      start_date: '2026-12-20',
      end_date: '2026-12-10',
    });
    expect(before.status).toBe(400);
    expect(before.body.error.code).toBe('VALIDATION_FAILED');
    expect(before.body.error.message).toContain('end_date');

    const same = await request(app).post('/seasonal-thresholds').send({
      sku: 'MUG-WHT-330ML-001',
      label: 'Same day',
      min_stock_level: 150,
      batch_size: 200,
      start_date: '2026-12-20',
      end_date: '2026-12-20',
    });
    expect(same.status).toBe(400);

    const badCalendar = await request(app).post('/seasonal-thresholds').send({
      sku: 'MUG-WHT-330ML-001',
      label: 'Impossible date',
      min_stock_level: 150,
      batch_size: 200,
      start_date: '2026-02-30',
      end_date: '2026-03-05',
    });
    expect(badCalendar.status).toBe(400);
  });

  it('returns 409 CONFLICT when creating or updating an overlapping threshold for the same SKU', async () => {
    const first = await request(app).post('/seasonal-thresholds').send({
      sku: 'MUG-WHT-330ML-001',
      label: 'December Peak',
      min_stock_level: 200,
      batch_size: 300,
      start_date: '2026-12-01',
      end_date: '2026-12-31',
    });
    expect(first.status).toBe(201);

    const overlap = await request(app).post('/seasonal-thresholds').send({
      sku: 'MUG-WHT-330ML-001',
      label: 'Christmas Overlap',
      min_stock_level: 250,
      batch_size: 350,
      start_date: '2026-12-15',
      end_date: '2027-01-05',
    });
    expect(overlap.status).toBe(409);
    expect(overlap.body.error.code).toBe('CONFLICT');

    // Different SKU in the same period is allowed
    const otherSku = await request(app).post('/seasonal-thresholds').send({
      sku: 'TSH-WHT-M-001',
      label: 'December Shirts',
      min_stock_level: 300,
      batch_size: 400,
      start_date: '2026-12-01',
      end_date: '2026-12-31',
    });
    expect(otherSku.status).toBe(201);

    // Non-overlapping period on the same SKU is allowed, then updating it to overlap fails with 409
    const january = await request(app).post('/seasonal-thresholds').send({
      sku: 'MUG-WHT-330ML-001',
      label: 'January Sale',
      min_stock_level: 180,
      batch_size: 250,
      start_date: '2027-01-01',
      end_date: '2027-01-31',
    });
    expect(january.status).toBe(201);

    const overlapOnUpdate = await request(app)
      .put(`/seasonal-thresholds/${january.body.threshold_id}`)
      .send({
        sku: 'MUG-WHT-330ML-001',
        label: 'January Extended',
        min_stock_level: 180,
        batch_size: 250,
        start_date: '2026-12-25',
        end_date: '2027-01-31',
      });
    expect(overlapOnUpdate.status).toBe(409);
    expect(overlapOnUpdate.body.error.code).toBe('CONFLICT');
  });

  it('returns 404 NOT_FOUND for unknown SKU or threshold ID', async () => {
    const unknownSku = await request(app).post('/seasonal-thresholds').send({
      sku: 'NOPE-999',
      label: 'Ghost',
      min_stock_level: 10,
      batch_size: 50,
      start_date: '2026-12-01',
      end_date: '2026-12-31',
    });
    expect(unknownSku.status).toBe(404);
    expect(unknownSku.body.error.code).toBe('NOT_FOUND');

    const unknownUpdate = await request(app).put('/seasonal-thresholds/missing-id').send({
      sku: 'MUG-WHT-330ML-001',
      label: 'Ghost',
      min_stock_level: 10,
      batch_size: 50,
      start_date: '2026-12-01',
      end_date: '2026-12-31',
    });
    expect(unknownUpdate.status).toBe(404);

    const unknownDelete = await request(app).delete('/seasonal-thresholds/missing-id');
    expect(unknownDelete.status).toBe(404);
  });
});

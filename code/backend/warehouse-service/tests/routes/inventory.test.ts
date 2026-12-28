import { describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals';
import request from 'supertest';
import type { Express } from 'express';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';

describe('inventory routes', () => {
  let prisma: PrismaClient;
  let app: Express;

  beforeAll(async () => {
    createTestDatabase('test-inventory-routes');
    const prismaMod = await import('../../src/lib/prisma.js');
    const appMod = await import('../../src/app.js');
    prisma = prismaMod.prisma;
    app = appMod.app;
  });

  beforeEach(async () => {
    await prisma.outboxEvent.deleteMany();
    await prisma.stockMovement.deleteMany();
    await prisma.stockReservation.deleteMany();
    await prisma.seasonalThreshold.deleteMany();
    await prisma.inventoryItem.deleteMany();
    const { seedInventory } = await import('../../prisma/seed.js');
    await seedInventory(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('GET /inventory returns the 24 seeded SKUs with pagination and API spec fields', async () => {
    const res = await request(app).get('/inventory');

    expect(res.status).toBe(200);
    expect(res.body.page).toBe(1);
    expect(res.body.page_size).toBe(25);
    expect(res.body.total).toBe(24);
    expect(res.body.data).toHaveLength(24);
    expect(res.body.data[0]).toMatchObject({
      sku: 'CSH-GRY-40X40-001',
      quantity_reserved: 0,
      is_below_reorder_point: false,
    });
    expect(res.body.data[0].quantity_available).toBe(res.body.data[0].quantity_on_hand);
  });

  it('subtracts active reservations and applies active seasonal thresholds', async () => {
    const now = new Date();
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);

    await prisma.stockReservation.create({
      data: {
        reservationId: '11111111-1111-4111-8111-111111111111',
        orderId: '22222222-2222-4222-8222-222222222222',
        sku: 'MUG-WHT-330ML-001',
        quantity: 20,
        priorityTier: 'B2B',
        status: 'ACTIVE',
      },
    });

    await prisma.seasonalThreshold.create({
      data: {
        thresholdId: '33333333-3333-4333-8333-333333333333',
        sku: 'MUG-WHT-330ML-001',
        label: 'Christmas peak',
        minStockLevel: 200,
        batchSize: 100,
        startDate: yesterday,
        endDate: tomorrow,
      },
    });

    const res = await request(app).get('/inventory/MUG-WHT-330ML-001');

    expect(res.status).toBe(200);
    expect(res.body.sku).toBe('MUG-WHT-330ML-001');
    expect(res.body.quantity_reserved).toBe(20);
    expect(res.body.quantity_available).toBe(res.body.quantity_on_hand - 20);
    expect(res.body.reorder_point).toBe(200);
    expect(res.body.is_below_reorder_point).toBe(true);
  });

  it('supports page and page_size and rejects invalid pagination with 400', async () => {
    const paged = await request(app).get('/inventory?page=2&page_size=2');
    expect(paged.status).toBe(200);
    expect(paged.body.data).toHaveLength(2);
    expect(paged.body.page).toBe(2);
    expect(paged.body.total).toBe(24);

    const invalid = await request(app).get('/inventory?page=0');
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('GET /inventory/:sku returns 404 NOT_FOUND for an unknown SKU', async () => {
    const res = await request(app).get('/inventory/NOPE-999');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('GET /inventory/:sku/movements returns saved movements with type, quantity, reason and time', async () => {
    const { recordRestockDelivery, recordBlanksShipped } = await import(
      '../../src/services/stockMovementService.js'
    );
    await recordRestockDelivery(
      { sku: 'MUG-WHT-330ML-001', quantity: 30, restockOrderId: 'rst-1', idempotencyKey: 'route-k1' },
      prisma,
    );
    await recordBlanksShipped(
      { sku: 'MUG-WHT-330ML-001', quantity: 12, orderId: 'ord-1', idempotencyKey: 'route-k2' },
      prisma,
    );

    const res = await request(app).get('/inventory/MUG-WHT-330ML-001/movements');

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data[0]).toEqual(
      expect.objectContaining({
        sku: 'MUG-WHT-330ML-001',
        movement_type: expect.any(String),
        quantity_delta: expect.any(Number),
        reason: expect.any(String),
        created_at: expect.any(String),
      }),
    );

    const missing = await request(app).get('/inventory/NOPE-999/movements');
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
  });
});

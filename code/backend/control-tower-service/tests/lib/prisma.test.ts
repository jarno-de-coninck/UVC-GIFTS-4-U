/**
 * Integration tests for the `tracked_order` table, through the Prisma client in `lib/prisma.ts`.
 *
 * Runs against a real SQLite database in `data/test.sqlite`, created fresh
 * from the migrations, so the tests never touch the development database.
 *
 * @module tests/lib/prisma
 */
import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';

// Set before anything reads it; dotenv never overwrites a variable that is already set
process.env.DATABASE_URL = 'file:./data/test.sqlite';
rmSync('data/test.sqlite', { force: true });
// Jest gives each test file its own copy of process.env, so pass it on to the child process explicitly
execSync('npx prisma migrate deploy', { stdio: 'ignore', env: { ...process.env } });

// Imported after DATABASE_URL is set, because the client reads it when it is loaded
const { prisma } = await import('../../src/lib/prisma.js');

beforeEach(async () => {
  await prisma.trackedOrder.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Tests for saving orders in the tracked_order table. */
describe('tracked_order', () => {
  it('saves an order with its order number and status ORDER_RECEIVED', async () => {
    await prisma.trackedOrder.create({
      data: { orderId: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21', orderNumber: 'G4U-2026-000123', currentStatus: 'ORDER_RECEIVED' },
    });

    const saved = await prisma.trackedOrder.findUnique({ where: { orderId: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21' } });

    expect(saved).toEqual({
      orderId: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21',
      orderNumber: 'G4U-2026-000123',
      currentStatus: 'ORDER_RECEIVED',
    });
  });

  it('rejects a second order with the same order number', async () => {
    const order = { orderNumber: 'G4U-2026-000123', currentStatus: 'ORDER_RECEIVED' } as const;
    await prisma.trackedOrder.create({ data: { ...order, orderId: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21' } });

    await expect(
      prisma.trackedOrder.create({ data: { ...order, orderId: '7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12' } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });
});

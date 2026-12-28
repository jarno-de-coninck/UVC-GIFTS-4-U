import { describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import { DEFAULT_SKUS, seedInventory } from '../../prisma/seed.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';

let prisma: PrismaClient;

beforeAll(async () => {
  createTestDatabase('test-seed');
  const mod = await import('../../src/lib/prisma.js');
  prisma = mod.prisma;
});

beforeEach(async () => {
  await prisma.inventoryItem.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('warehouse database seed', () => {
  it('seeds all 24 GIFTS-4-U SKUs with starting stock and reorder points on an empty DB', async () => {
    await seedInventory(prisma);

    const items = await prisma.inventoryItem.findMany({ orderBy: { sku: 'asc' } });

    expect(items).toHaveLength(24);
    expect(items.map((i) => i.sku)).toEqual(
      [...DEFAULT_SKUS].map((s) => s.sku).sort(),
    );

    for (const item of items) {
      expect(item.quantityOnHand).toBeGreaterThan(0);
      expect(item.defaultReorderPoint).toBeGreaterThan(0);
      expect(item.defaultBatchSize).toBeGreaterThan(0);
    }
  });

  it('does not overwrite existing stock or duplicate rows when run twice', async () => {
    await seedInventory(prisma);
    await prisma.inventoryItem.update({
      where: { sku: 'MUG-WHT-330ML-001' },
      data: { quantityOnHand: 42 },
    });

    await seedInventory(prisma);

    const items = await prisma.inventoryItem.findMany();
    const mug = await prisma.inventoryItem.findUnique({ where: { sku: 'MUG-WHT-330ML-001' } });

    expect(items).toHaveLength(24);
    expect(mug?.quantityOnHand).toBe(42);
  });
});

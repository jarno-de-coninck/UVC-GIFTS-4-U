import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { SKU_LIST } from '../helpers/skuList.js';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';

let prisma: PrismaClient;

beforeAll(async () => {
  createTestDatabase('test-prisma');
  const mod = await import('../../src/lib/prisma.js');
  prisma = mod.prisma;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('webshop database schema', () => {
  it('has the fixed list of 24 SKUs from the start (WS-FR001)', async () => {
    const products = await prisma.product.findMany({ orderBy: { sku: 'asc' } });

    expect(products.map((p) => p.sku)).toEqual(SKU_LIST);
  });

  it('gives every colour and size of a product the same name, description and price', async () => {
    const products = await prisma.product.findMany();
    const perType = new Map<string, Set<string>>();

    for (const { sku, name, description, unitPrice } of products) {
      const type = sku.split('-')[0];
      perType.set(type, (perType.get(type) ?? new Set()).add(`${name}|${description}|${unitPrice}`));
    }

    expect(perType.size).toBe(6);
    for (const variants of perType.values()) expect(variants.size).toBe(1);
  });

  it('has a name, a description and a price for every product', async () => {
    const products = await prisma.product.findMany();

    for (const product of products) {
      expect(product.name).not.toBe('');
      expect(product.description).not.toBe('');
      expect(product.unitPrice.toNumber()).toBeGreaterThan(0);
    }
  });

  it('starts every product without a stock report from the warehouse', async () => {
    const products = await prisma.product.findMany();

    for (const product of products) {
      expect(product.cachedStockLevel).toBe(0);
      expect(product.stockUpdatedAt).toBeNull();
    }
  });

  it('stores the cached stock level and the time of the report', async () => {
    const reportedAt = new Date('2026-12-07T14:00:00Z');

    await prisma.product.update({ where: { sku: 'MUG-WHT-330ML-001' }, data: { cachedStockLevel: 42, stockUpdatedAt: reportedAt } });
    const mug = await prisma.product.findUniqueOrThrow({ where: { sku: 'MUG-WHT-330ML-001' } });

    expect(mug.cachedStockLevel).toBe(42);
    expect(mug.stockUpdatedAt).toEqual(reportedAt);
  });
});

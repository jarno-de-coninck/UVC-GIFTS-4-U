import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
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
  it('has the fixed catalogue of the six products from the start (WS-FR001)', async () => {
    const products = await prisma.product.findMany({ orderBy: { sku: 'asc' } });

    expect(products.map((p) => p.sku)).toEqual(['CSH-001', 'DUV-001', 'MUG-001', 'PHC-001', 'STF-001', 'TSH-001']);
  });

  it('has a name, a description and a price for every product', async () => {
    const products = await prisma.product.findMany();

    for (const product of products) {
      expect(product.name).not.toBe('');
      expect(product.description).not.toBe('');
      expect(product.unitPrice.toNumber()).toBeGreaterThan(0);
    }
  });
});

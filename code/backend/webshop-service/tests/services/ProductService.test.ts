import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import type { ProductService } from '../../src/services/ProductService.js';

describe('ProductService', () => {
  let prisma: PrismaClient;
  let service: ProductService;

  beforeAll(async () => {
    createTestDatabase('test-product-service');
    prisma = (await import('../../src/lib/prisma.js')).prisma;
    const { ProductService } = await import('../../src/services/ProductService.js');
    service = new ProductService(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  describe('listProducts', () => {
    it('returns the six products of the catalogue in the shape of the API specification (WS-FR001)', async () => {
      const result = await service.listProducts({ page: 1, pageSize: 25 });

      expect(result).toMatchObject({ page: 1, page_size: 25, total: 6 });
      expect(result.data.map((p) => p.sku)).toEqual(['CSH-001', 'DUV-001', 'MUG-001', 'PHC-001', 'STF-001', 'TSH-001']);
      expect(result.data[2]).toEqual({
        sku: 'MUG-001',
        name: 'Photo mug',
        description: expect.any(String),
        unit_price: 14.95,
      });
    });

    it('supports pages', async () => {
      const result = await service.listProducts({ page: 2, pageSize: 4 });

      expect(result.data.map((p) => p.sku)).toEqual(['STF-001', 'TSH-001']);
      expect(result).toMatchObject({ page: 2, page_size: 4, total: 6 });
    });
  });

  describe('getProduct', () => {
    it('returns one product', async () => {
      const product = await service.getProduct('TSH-001');

      expect(product).toEqual({
        sku: 'TSH-001',
        name: 'Custom T-shirt',
        description: expect.any(String),
        unit_price: 24.95,
      });
    });

    it('throws NotFoundError for a SKU that is not in the catalogue', async () => {
      await expect(service.getProduct('NOPE-999')).rejects.toMatchObject({
        name: 'NotFoundError',
        message: "Product 'NOPE-999' not found.",
      });
    });
  });
});

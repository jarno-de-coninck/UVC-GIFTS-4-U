import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, jest } from '@jest/globals';
import { SKU_LIST } from '../helpers/skuList.js';
import { createTestDatabase } from '../helpers/testDatabase.js';
import { validStockLevelChanged } from '../messaging/fixtures.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import type { ProductService } from '../../src/services/ProductService.js';
import type { StockLevelConsumer } from '../../src/consumers/StockLevelConsumer.js';

/**
 * Expected delivery days for a product that is in stock / out of stock.
 * These follow the rule in `toProduct` (see the Product resource in products/api-specification.md),
 * so change both together.
 */
const DELIVERY_DAYS_IN_STOCK = 6;
const DELIVERY_DAYS_OUT_OF_STOCK = 14;

describe('ProductService', () => {
  let prisma: PrismaClient;
  let service: ProductService;
  let consumer: StockLevelConsumer;

  beforeAll(async () => {
    createTestDatabase('test-product-service');
    prisma = (await import('../../src/lib/prisma.js')).prisma;
    const { ProductService } = await import('../../src/services/ProductService.js');
    const { StockLevelConsumer } = await import('../../src/consumers/StockLevelConsumer.js');
    service = new ProductService(prisma);
    consumer = new StockLevelConsumer(prisma);
  });

  // Every test starts from a catalogue that has not received any stock yet, so test order does not matter
  beforeEach(async () => {
    await prisma.product.updateMany({ data: { cachedStockLevel: 0, stockUpdatedAt: null } });
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const setStock = (sku: string, cachedStockLevel: number) =>
    prisma.product.update({ where: { sku }, data: { cachedStockLevel } });

  describe('listProducts', () => {
    it('returns the 24 SKUs of the catalogue on the default page, in the shape of the API specification (WS-FR001)', async () => {
      const result = await service.listProducts({ page: 1, pageSize: 25 });

      expect(result).toMatchObject({ page: 1, page_size: 25, total: 24 });
      expect(result.data.map((p) => p.sku)).toEqual(SKU_LIST);
      expect(result.data.find((p) => p.sku === 'MUG-WHT-330ML-001')).toEqual({
        sku: 'MUG-WHT-330ML-001',
        name: 'Photo mug',
        description: expect.any(String),
        unit_price: 14.95,
        stock_level: 0,
        in_stock: false,
        expected_delivery_days: DELIVERY_DAYS_OUT_OF_STOCK,
      });
    });

    it('supports pages', async () => {
      const result = await service.listProducts({ page: 2, pageSize: 20 });

      expect(result.data.map((p) => p.sku)).toEqual(SKU_LIST.slice(20));
      expect(result).toMatchObject({ page: 2, page_size: 20, total: 24 });
    });

    it('has a stock level on every product, 0 and not in stock until the warehouse has reported it', async () => {
      const { data } = await service.listProducts({ page: 1, pageSize: 25 });

      expect(data).toHaveLength(24);
      for (const product of data) {
        expect(product).toMatchObject({ stock_level: 0, in_stock: false });
      }
    });

    it('returns the stock of each product on its own product', async () => {
      await setStock('MUG-WHT-330ML-001', 180);
      await setStock('TSH-WHT-M-001', 3);

      const { data } = await service.listProducts({ page: 1, pageSize: 25 });
      const bySku = Object.fromEntries(data.map((p) => [p.sku, p]));

      expect(bySku['MUG-WHT-330ML-001']).toMatchObject({ stock_level: 180, in_stock: true });
      expect(bySku['TSH-WHT-M-001']).toMatchObject({ stock_level: 3, in_stock: true });
      expect(bySku['CSH-WHT-40X40-001']).toMatchObject({ stock_level: 0, in_stock: false });
    });
  });

  describe('getProduct', () => {
    it('returns one product', async () => {
      const product = await service.getProduct('TSH-WHT-M-001');

      expect(product).toEqual({
        sku: 'TSH-WHT-M-001',
        name: 'Custom T-shirt',
        description: expect.any(String),
        unit_price: 24.95,
        stock_level: 0,
        in_stock: false,
        expected_delivery_days: DELIVERY_DAYS_OUT_OF_STOCK,
      });
    });

    it('returns the cached stock of the warehouse as stock_level and marks the product as in stock', async () => {
      await setStock('TSH-WHT-M-001', 42);

      const product = await service.getProduct('TSH-WHT-M-001');

      expect(product).toMatchObject({
        stock_level: 42,
        in_stock: true,
        expected_delivery_days: DELIVERY_DAYS_IN_STOCK,
      });
    });

    it('counts one item as in stock, and none as not in stock', async () => {
      await setStock('MUG-WHT-330ML-001', 1);
      expect(await service.getProduct('MUG-WHT-330ML-001')).toMatchObject({ stock_level: 1, in_stock: true });

      await setStock('MUG-WHT-330ML-001', 0);
      expect(await service.getProduct('MUG-WHT-330ML-001')).toMatchObject({ stock_level: 0, in_stock: false });
    });

    it('changes the expected delivery days when the product goes out of stock', async () => {
      await setStock('MUG-WHT-330ML-001', 5);
      const inStock = await service.getProduct('MUG-WHT-330ML-001');

      await setStock('MUG-WHT-330ML-001', 0);
      const outOfStock = await service.getProduct('MUG-WHT-330ML-001');

      expect(inStock.expected_delivery_days).toBe(DELIVERY_DAYS_IN_STOCK);
      expect(outOfStock.expected_delivery_days).toBe(DELIVERY_DAYS_OUT_OF_STOCK);
    });

    it('shows the available stock from a stock.level_changed event (reserved items do not count)', async () => {
      await consumer.handle(validStockLevelChanged);

      // The fixture reports 200 on hand, 20 reserved: 180 available for MUG-WHT-330ML-001
      expect(await service.getProduct('MUG-WHT-330ML-001')).toMatchObject({ stock_level: 180, in_stock: true });
    });

    it('does not show the stock of an older event over a newer one', async () => {
      await consumer.handle(validStockLevelChanged);
      await consumer.handle({
        ...validStockLevelChanged,
        event_id: '0d6f4d8e-6a3b-4c1e-9d0a-3f5a1b2c7e90',
        occurred_at: '2026-12-07T13:00:00Z',
        data: { ...validStockLevelChanged.data, quantity_on_hand: 10, quantity_reserved: 0, quantity_available: 10 },
      });

      expect((await service.getProduct('MUG-WHT-330ML-001')).stock_level).toBe(180);
    });

    it('throws NotFoundError for a SKU that is not in the catalogue', async () => {
      await expect(service.getProduct('NOPE-999')).rejects.toMatchObject({
        name: 'NotFoundError',
        message: "Product 'NOPE-999' not found.",
      });
    });
  });
});
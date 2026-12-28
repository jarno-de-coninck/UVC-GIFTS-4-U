import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, jest } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import { validStockLevelChanged } from '../messaging/fixtures.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import type { StockLevelConsumer } from '../../src/consumers/StockLevelConsumer.js';

/** A stock.level_changed for a SKU, with its own event_id, time and available stock. */
function stockLevelChanged(sku: string, available: number, occurredAt: string, eventId = randomUUID()) {
  return {
    ...validStockLevelChanged,
    event_id: eventId,
    occurred_at: occurredAt,
    data: { ...validStockLevelChanged.data, sku, quantity_on_hand: available, quantity_reserved: 0, quantity_available: available },
  };
}

describe('StockLevelConsumer', () => {
  let prisma: PrismaClient;
  let consumer: StockLevelConsumer;

  beforeAll(async () => {
    createTestDatabase('test-stock-consumer');
    prisma = (await import('../../src/lib/prisma.js')).prisma;
    const { StockLevelConsumer } = await import('../../src/consumers/StockLevelConsumer.js');
    consumer = new StockLevelConsumer(prisma);
  });

  beforeEach(async () => {
    await prisma.product.updateMany({ data: { cachedStockLevel: 0, stockUpdatedAt: null } });
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const stockOf = async (sku: string) => prisma.product.findUniqueOrThrow({ where: { sku } });

  it('saves the available stock and the time of the event as the cached stock', async () => {
    await consumer.handle(stockLevelChanged('MUG-WHT-330ML-001', 180, '2026-12-07T14:00:00Z'));

    const mug = await stockOf('MUG-WHT-330ML-001');
    expect(mug.cachedStockLevel).toBe(180);
    expect(mug.stockUpdatedAt).toEqual(new Date('2026-12-07T14:00:00Z'));
  });

  it('saves the available stock, so reserved products do not count', async () => {
    const event = stockLevelChanged('MUG-WHT-330ML-001', 0, '2026-12-07T14:00:00Z');
    event.data = { ...event.data, quantity_on_hand: 200, quantity_reserved: 200, quantity_available: 0 };

    await consumer.handle(event);

    expect((await stockOf('MUG-WHT-330ML-001')).cachedStockLevel).toBe(0);
  });

  it('only changes the product the event is about', async () => {
    await consumer.handle(stockLevelChanged('MUG-WHT-330ML-001', 180, '2026-12-07T14:00:00Z'));

    const others = await prisma.product.findMany({ where: { sku: { not: 'MUG-WHT-330ML-001' } } });
    expect(others).toHaveLength(23);
    for (const product of others) {
      expect(product.cachedStockLevel).toBe(0);
      expect(product.stockUpdatedAt).toBeNull();
    }
  });

  it('applies a duplicate of an event without changing anything', async () => {
    const event = stockLevelChanged('MUG-WHT-330ML-001', 180, '2026-12-07T14:00:00Z');

    await consumer.handle(event);
    await consumer.handle(event);

    const mug = await stockOf('MUG-WHT-330ML-001');
    expect(mug.cachedStockLevel).toBe(180);
    expect(mug.stockUpdatedAt).toEqual(new Date('2026-12-07T14:00:00Z'));
  });

  it('applies a newer event over an older one', async () => {
    await consumer.handle(stockLevelChanged('MUG-WHT-330ML-001', 100, '2026-12-07T14:00:00Z'));

    await consumer.handle(stockLevelChanged('MUG-WHT-330ML-001', 90, '2026-12-07T14:00:30Z'));

    expect((await stockOf('MUG-WHT-330ML-001')).cachedStockLevel).toBe(90);
  });

  it('ignores an event about a SKU that is not in the catalogue', async () => {
    await consumer.handle(stockLevelChanged('XYZ-999', 50, '2026-12-07T14:00:00Z'));

    expect(await prisma.product.count()).toBe(24);
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('not a product in the catalogue'));
  });

  it('ignores an older event arriving after a newer one', async () => {
  await consumer.handle(
    stockLevelChanged('MUG-WHT-330ML-001', 80, '2026-12-07T14:02:00Z')
  );

  await consumer.handle(
    stockLevelChanged('MUG-WHT-330ML-001', 100, '2026-12-07T14:01:00Z')
  );

  const mug = await stockOf('MUG-WHT-330ML-001');

  expect(mug.cachedStockLevel).toBe(80);
  expect(mug.stockUpdatedAt).toEqual(new Date('2026-12-07T14:02:00Z'));
});

  it('does not save a message that breaks the event contract, and logs why', async () => {
    const event = stockLevelChanged('MUG-WHT-330ML-001', 180, '2026-12-07T14:00:00Z');

    await consumer.handle({ ...event, data: { ...event.data, quantity_available: -5 } });

    expect((await stockOf('MUG-WHT-330ML-001')).stockUpdatedAt).toBeNull();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('does not match the event contract'));
  });

  it.each([[null], [undefined], ['text'], [{}]])('does not crash on a message that is %p', async (message) => {
    await expect(consumer.handle(message)).resolves.toBeUndefined();

    expect(console.error).toHaveBeenCalled();
  });

  it('fails when saving fails, so the message is not acked', async () => {
    const broken = { product: { updateMany: jest.fn<() => Promise<never>>().mockRejectedValue(new Error('database is locked')) } };
    const { StockLevelConsumer } = await import('../../src/consumers/StockLevelConsumer.js');

    await expect(
      new StockLevelConsumer(broken as unknown as PrismaClient).handle(stockLevelChanged('MUG-WHT-330ML-001', 1, '2026-12-07T14:00:00Z')),
    ).rejects.toThrow('database is locked');
  });
});

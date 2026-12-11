/**
 * Tests for {@link PrintRequestConsumer} (US-PZ-01 AC1 + AC3).
 *
 * Uses a real, migrated SQLite test database, so the tests prove the print
 * job really ends up in the PRINTZ database.
 *
 * @module tests/consumers/PrintRequestConsumer
 */
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { PrintRequestConsumer } from '../../src/consumers/PrintRequestConsumer.js';
import { consume } from '../../src/messaging/consume.js';
import { fakeChannel, message } from '../helpers/fakeChannel.js';
import { ORDER_ID, PRINT_JOB_ID, printRequested } from '../messaging/fixtures.js';

const ACTION_ID = 'c3d4e5f6-a7b8-4c9d-8e0f-1a2b3c4d5e6f';

let prisma: PrismaClient;
let consumer: PrintRequestConsumer;

/** The valid print order with some of its data fields changed. */
const withData = (data: Record<string, unknown>) => {
  const event = printRequested();
  return { ...event, data: { ...event.data, ...data } };
};

/** The print job with its order lines, sorted by SKU so the order is fixed. */
const findPrintJob = (printJobId = PRINT_JOB_ID) =>
  prisma.printJob.findUnique({ where: { printJobId }, include: { items: { orderBy: { sku: 'asc' } } } });

beforeAll(async () => {
  createTestDatabase('test-print-request-consumer');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
  consumer = new PrintRequestConsumer(prisma);
});

beforeEach(async () => {
  await prisma.printJobItem.deleteMany();
  await prisma.printJob.deleteMany();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('PrintRequestConsumer (US-PZ-01 AC1)', () => {
  it('saves a print order from the warehouse as a print job that waits for its blanks', async () => {
    await consumer.handle(printRequested());

    const job = await findPrintJob();
    expect(job).toMatchObject({
      orderId: ORDER_ID,
      orderNumber: 'G4U-2026-000123',
      status: 'WAITING_FOR_BLANKS',
      expectedReadyDate: new Date('2026-12-16T00:00:00Z'),
      shipToStreet: 'Edisonweg 4',
      shipToPostalCode: '4382 NW',
      shipToCity: 'Vlissingen',
      shipToCountry: 'NL',
    });
  });

  it('saves every order line with its SKU, quantity and personalisation', async () => {
    await consumer.handle(printRequested());

    const job = await findPrintJob();
    expect(job?.items).toHaveLength(2);
    expect(job?.items[0]).toMatchObject({
      sku: 'MUG-WHT-330ML-001',
      quantity: 2,
      personalisationType: 'PHOTO',
      personalisationAssetUrl: 'https://cdn.gifts4u.local/uploads/photo-123.jpg',
      personalisationText: null,
    });
    expect(job?.items[1]).toMatchObject({
      sku: 'TSH-BLK-M-001',
      quantity: 1,
      personalisationType: 'TEXT',
      personalisationText: 'Happy birthday!',
      personalisationAssetUrl: null,
    });
  });

  it('stores that a print order has priority (B2B)', async () => {
    await consumer.handle(withData({ is_priority: true }));

    expect(await findPrintJob()).toMatchObject({ isPriority: true, isReprint: false, actionId: null });
  });

  it('stores a reprint with the Control Tower action that asked for it', async () => {
    await consumer.handle(withData({ is_reprint: true, action_id: ACTION_ID }));

    expect(await findPrintJob()).toMatchObject({ isReprint: true, actionId: ACTION_ID });
  });
});

describe('PrintRequestConsumer with a duplicate (US-PZ-01 AC3)', () => {
  it('saves the same print order only once', async () => {
    await consumer.handle(printRequested());
    await expect(consumer.handle(printRequested())).resolves.toBeUndefined();

    expect(await prisma.printJob.count()).toBe(1);
    expect(await prisma.printJobItem.count()).toBe(2);
  });

  it('logs the duplicate', async () => {
    await consumer.handle(printRequested());
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});

    await consumer.handle(printRequested());

    expect(log).toHaveBeenLastCalledWith(expect.stringContaining(`Print job ${PRINT_JOB_ID} was already saved`));
  });
});

describe('PrintRequestConsumer behind the queue', () => {
  const body = () => JSON.stringify(printRequested());
  let fake: ReturnType<typeof fakeChannel>;

  beforeEach(async () => {
    fake = fakeChannel();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    // No wait before a requeue: the test delivers the redelivery itself
    await consume(fake.connection, 'printz.print-requests', (msg) => consumer.handle(msg), 0);
  });

  it('acks the message after the print job is saved', async () => {
    const msg = message(body());

    await fake.deliver(msg);

    expect(fake.channel.ack).toHaveBeenCalledWith(msg);
    expect(await prisma.printJob.count()).toBe(1);
  });

  it('acks a redelivered print order that was already saved before a crash, without saving it again', async () => {
    await fake.deliver(message(body()));

    // PRINTZ crashed after saving but before the ack, so RabbitMQ delivers it again
    const redelivery = message(body(), true);
    await fake.deliver(redelivery);

    expect(fake.channel.ack).toHaveBeenCalledWith(redelivery);
    expect(await prisma.printJob.count()).toBe(1);
  });

  it('requeues the message when saving fails, and saves it once on the redelivery', async () => {
    // The database is briefly unavailable
    jest.spyOn(prisma.printJob, 'create').mockRejectedValueOnce(new Error('database is locked'));

    const first = message(body());
    await fake.deliver(first);
    const redelivery = message(body(), true);
    await fake.deliver(redelivery);

    expect(fake.channel.nack).toHaveBeenCalledWith(first, false, true);
    expect(fake.channel.ack).toHaveBeenCalledWith(redelivery);
    expect(await prisma.printJob.count()).toBe(1);
  });
});

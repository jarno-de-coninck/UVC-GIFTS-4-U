/**
 * Tests for {@link OutboxRelay} (US-DHL-02 AC3, US-DHL-13 AC1 + AC3).
 *
 * Uses a real, migrated SQLite test database and a fake sender, so the tests
 * prove which outbox rows are published and marked, without RabbitMQ.
 *
 * @module tests/messaging/OutboxRelay
 */
import { randomUUID } from 'node:crypto';
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { EventPublisher, type MessageSender } from '../../src/messaging/EventPublisher.js';
import { DEFAULT_INTERVAL_MS, OutboxRelay } from '../../src/messaging/OutboxRelay.js';
import { TransportRequestConsumer } from '../../src/consumers/TransportRequestConsumer.js';
import { shipmentRegistered } from './fixtures.js';

let prisma: PrismaClient;
let sender: { send: jest.Mock<MessageSender['send']> };
let relay: OutboxRelay;
let errorLog: jest.SpiedFunction<typeof console.error>;

/** Puts an event in the outbox the way DHL does, with a given creation time. */
const addToOutbox = async (event: ReturnType<typeof shipmentRegistered>, createdAt = new Date()) => {
  await prisma.outboxEvent.create({
    data: {
      eventId: event.event_id,
      eventType: event.event_type,
      correlationId: event.correlation_id,
      payload: JSON.stringify(event),
      createdAt,
    },
  });
};

const unpublished = () => prisma.outboxEvent.count({ where: { publishedAt: null } });

const brokerDown = () => {
  sender.send.mockRejectedValue(new Error('No open RabbitMQ channel'));
};

/** A valid transport.requested from PRINTZ to a customer, for a new order. */
const transportRequested = () => {
  const orderId = randomUUID();
  return {
    event_id: randomUUID(),
    event_type: 'transport.requested',
    event_version: 1,
    occurred_at: '2026-12-11T14:00:00Z',
    producer: 'PRINTZ',
    correlation_id: orderId,
    data: {
      request_id: randomUUID(),
      leg: 'PRINTZ_TO_CUSTOMER',
      reference_type: 'ORDER',
      reference_id: orderId,
      origin: { street: 'Printstraat 5', postal_code: '4331 BB', city: 'Middelburg', country: 'NL' },
      destination: { street: 'Hoofdstraat 10', postal_code: '3511 CD', city: 'Utrecht', country: 'NL' },
      parcel: { weight_kg: 2.5, volume_cm3: 12000 },
      is_priority: false,
      requested_pickup_date: '2026-12-11T14:00:00Z',
    },
  };
};

beforeAll(async () => {
  createTestDatabase('test-outbox-relay');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
});

beforeEach(async () => {
  await prisma.outboxEvent.deleteMany();
  await prisma.shipmentEvent.deleteMany();
  await prisma.shipment.deleteMany();
  sender = { send: jest.fn<MessageSender['send']>(async () => {}) };
  relay = new OutboxRelay(prisma, new EventPublisher(sender));
  jest.spyOn(console, 'log').mockImplementation(() => {});
  errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  relay.stop();
  jest.restoreAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('OutboxRelay', () => {
  it('publishes an unpublished event on gifts4u.events with its event_type as routing key', async () => {
    await addToOutbox(shipmentRegistered());

    await relay.runOnce();

    expect(sender.send).toHaveBeenCalledWith('gifts4u.events', 'shipment.registered', shipmentRegistered());
  });

  it('marks a published event with published_at (US-DHL-13 AC3)', async () => {
    await addToOutbox(shipmentRegistered());

    await relay.runOnce();

    const row = await prisma.outboxEvent.findUniqueOrThrow({ where: { eventId: shipmentRegistered().event_id } });
    expect(row.publishedAt).toBeInstanceOf(Date);
  });

  it('does not publish an event again in the next round (US-DHL-13 AC3)', async () => {
    await addToOutbox(shipmentRegistered());

    await relay.runOnce();
    await relay.runOnce();

    expect(sender.send).toHaveBeenCalledTimes(1);
  });

  it('publishes the oldest event first', async () => {
    const newer = { ...shipmentRegistered(), event_id: '22222222-2222-4222-8222-222222222222' };
    const older = { ...shipmentRegistered(), event_id: '11111111-1111-4111-8111-111111111111' };
    await addToOutbox(newer, new Date('2026-12-11T14:00:01Z'));
    await addToOutbox(older, new Date('2026-12-11T14:00:00Z'));

    await relay.runOnce();

    expect(sender.send.mock.calls.map(([, , event]) => event.event_id)).toEqual([older.event_id, newer.event_id]);
  });

  it('publishes at most batchSize events per round and the rest in the next round', async () => {
    for (const eventId of ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333']) {
      await addToOutbox({ ...shipmentRegistered(), event_id: eventId });
    }
    relay = new OutboxRelay(prisma, new EventPublisher(sender), 1000, 2);

    await expect(relay.runOnce()).resolves.toBe(2);
    await expect(relay.runOnce()).resolves.toBe(1);
  });
});

describe('OutboxRelay while RabbitMQ is down', () => {
  it('leaves the event unpublished in the outbox', async () => {
    brokerDown();
    await addToOutbox(shipmentRegistered());

    await expect(relay.runOnce()).resolves.toBe(0);

    expect(await unpublished()).toBe(1);
  });

  it('publishes the event in a later round once RabbitMQ is back', async () => {
    brokerDown();
    await addToOutbox(shipmentRegistered());
    await relay.runOnce();

    sender.send.mockReset().mockResolvedValue(undefined);
    await relay.runOnce();

    expect(sender.send).toHaveBeenCalledTimes(1);
    expect(await unpublished()).toBe(0);
  });

  it('does not mark the event as published when the connection drops before RabbitMQ confirms it', async () => {
    sender.send.mockRejectedValue(new Error('channel closed'));
    await addToOutbox(shipmentRegistered());

    await relay.runOnce();

    expect(sender.send).toHaveBeenCalledTimes(1);
    expect(await unpublished()).toBe(1);
  });

  it('logs only the first failed round', async () => {
    brokerDown();
    await addToOutbox(shipmentRegistered());

    await relay.runOnce();
    await relay.runOnce();

    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(errorLog.mock.calls[0]?.[0]).toContain('No open RabbitMQ channel');
  });
});

describe('OutboxRelay with an event that breaks the contract', () => {
  it('does not publish it and leaves it in the outbox', async () => {
    const event = shipmentRegistered();
    event.data.van_count = 0;
    await addToOutbox(event);

    await relay.runOnce();

    expect(sender.send).not.toHaveBeenCalled();
    expect(await unpublished()).toBe(1);
  });

  it('still publishes the valid events after it', async () => {
    const invalid = shipmentRegistered();
    invalid.data.van_count = 0;
    const valid = { ...shipmentRegistered(), event_id: '33333333-3333-4333-8333-333333333333' };
    await addToOutbox(invalid, new Date('2026-12-11T14:00:00Z'));
    await addToOutbox(valid, new Date('2026-12-11T14:00:01Z'));

    await expect(relay.runOnce()).resolves.toBe(1);

    expect(sender.send).toHaveBeenCalledWith('gifts4u.events', 'shipment.registered', valid);
  });
});

describe('OutboxRelay with TransportRequestConsumer', () => {
  it('publishes exactly one shipment.registered for a consumed transport request (US-DHL-02 AC3)', async () => {
    const consumer = new TransportRequestConsumer(prisma);
    const request = transportRequested();

    const shipment = await consumer.handle(request);
    await relay.runOnce();
    await relay.runOnce();

    expect(sender.send).toHaveBeenCalledTimes(1);
    const [, routingKey, event] = sender.send.mock.calls[0]!;
    expect(routingKey).toBe('shipment.registered');
    expect(event).toMatchObject({
      producer: 'DHL',
      correlation_id: request.correlation_id,
      causation_id: request.event_id,
      data: {
        shipment_id: shipment!.shipmentId,
        tracking_number: shipment!.trackingNumber,
        reference_type: 'ORDER',
        reference_id: request.data.reference_id,
        van_type: 'SMALL_VAN',
        van_count: 1,
      },
    });
    expect(await unpublished()).toBe(0);
  });

  it('keeps the default relay interval at 500 ms or less, so an event waits about 1 second at most (DHL-NFR001)', () => {
    expect(DEFAULT_INTERVAL_MS).toBeLessThanOrEqual(500);
  });

  it('publishes shipment.registered within 2 seconds after the transport request arrives', async () => {
    const TWO_SECONDS = 2000;
    const consumer = new TransportRequestConsumer(prisma);
    relay.start();
    const started = Date.now();

    await consumer.handle(transportRequested());
    while (sender.send.mock.calls.length === 0 && Date.now() - started < TWO_SECONDS * 2) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }

    expect(sender.send).toHaveBeenCalledTimes(1);
    expect(Date.now() - started).toBeLessThan(TWO_SECONDS);
  }, 10_000);
});

describe('OutboxRelay.start', () => {
  it('publishes waiting events in the background', async () => {
    await addToOutbox(shipmentRegistered());
    relay = new OutboxRelay(prisma, new EventPublisher(sender), 10);

    relay.start();
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(sender.send).toHaveBeenCalledTimes(1);
    expect(await unpublished()).toBe(0);
  });
});

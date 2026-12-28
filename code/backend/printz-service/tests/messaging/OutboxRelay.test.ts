/**
 * Tests for {@link OutboxRelay} (US-PZ-13 AC2 + AC3).
 *
 * Uses a real, migrated SQLite test database and a fake sender, so the tests
 * prove which outbox rows are published and marked, without RabbitMQ.
 *
 * @module tests/messaging/OutboxRelay
 */
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { EventPublisher, type MessageSender } from '../../src/messaging/EventPublisher.js';
import { OutboxRelay } from '../../src/messaging/OutboxRelay.js';
import { printCompleted, printReadyToShip, printStarted } from './fixtures.js';

type OutboxPayload = { event_id: string; event_type: string; correlation_id: string };

let prisma: PrismaClient;
let sender: { send: jest.Mock<MessageSender['send']> };
let relay: OutboxRelay;
let errorLog: jest.SpiedFunction<typeof console.error>;

/** The fixtures share one event_id; outbox rows need their own. */
const withId = <T extends OutboxPayload>(event: T, eventId: string): T => ({ ...event, event_id: eventId });

/** Puts an event in the outbox the way PRINTZ will, with a given creation time. */
const addToOutbox = async (event: OutboxPayload, createdAt = new Date()) => {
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

const brokerBack = () => {
  sender.send.mockReset().mockResolvedValue(undefined);
};

beforeAll(async () => {
  createTestDatabase('test-outbox-relay');
  // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
  prisma = (await import('../../src/lib/prisma.js')).prisma;
});

beforeEach(async () => {
  await prisma.outboxEvent.deleteMany();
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
    await addToOutbox(printStarted());

    await relay.runOnce();

    expect(sender.send).toHaveBeenCalledWith('gifts4u.events', 'print.started', printStarted());
  });

  it('marks a published event with published_at', async () => {
    await addToOutbox(printStarted());

    await relay.runOnce();

    const row = await prisma.outboxEvent.findUniqueOrThrow({ where: { eventId: printStarted().event_id } });
    expect(row.publishedAt).toBeInstanceOf(Date);
  });

  it('does not publish an event again in the next round', async () => {
    await addToOutbox(printStarted());

    await relay.runOnce();
    await relay.runOnce();

    expect(sender.send).toHaveBeenCalledTimes(1);
  });

  it('publishes the oldest event first', async () => {
    const newer = withId(printStarted(), '22222222-2222-4222-8222-222222222222');
    const older = withId(printStarted(), '11111111-1111-4111-8111-111111111111');
    await addToOutbox(newer, new Date('2026-12-16T09:00:01Z'));
    await addToOutbox(older, new Date('2026-12-16T09:00:00Z'));

    await relay.runOnce();

    expect(sender.send.mock.calls.map(([, , event]) => event.event_id)).toEqual([older.event_id, newer.event_id]);
  });
});

describe('OutboxRelay while RabbitMQ is down (AC2)', () => {
  it('leaves the event pending in the outbox', async () => {
    brokerDown();
    await addToOutbox(printStarted());

    await expect(relay.runOnce()).resolves.toBe(0);

    expect(await unpublished()).toBe(1);
  });

  it('keeps running in the background without crashing', async () => {
    brokerDown();
    await addToOutbox(printStarted());
    relay = new OutboxRelay(prisma, new EventPublisher(sender), 10);

    relay.start();
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(sender.send.mock.calls.length).toBeGreaterThan(1);
    expect(await unpublished()).toBe(1);
  });

  it('does not mark the event as published when the connection drops before RabbitMQ confirms it', async () => {
    sender.send.mockRejectedValue(new Error('channel closed'));
    await addToOutbox(printStarted());

    await relay.runOnce();

    expect(sender.send).toHaveBeenCalledTimes(1);
    expect(await unpublished()).toBe(1);
  });

  it('logs only the first failed round', async () => {
    brokerDown();
    await addToOutbox(printStarted());

    await relay.runOnce();
    await relay.runOnce();

    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(errorLog.mock.calls[0]?.[0]).toContain('No open RabbitMQ channel');
  });
});

describe('OutboxRelay once RabbitMQ is back (AC3)', () => {
  /** Three events of one print job, saved while RabbitMQ is down. */
  const started = withId(printStarted(), '11111111-1111-4111-8111-111111111111');
  const completed = withId(printCompleted(), '22222222-2222-4222-8222-222222222222');
  const readyToShip = withId(printReadyToShip(), '33333333-3333-4333-8333-333333333333');

  beforeEach(async () => {
    brokerDown();
    await addToOutbox(started, new Date('2026-12-16T09:00:00Z'));
    await addToOutbox(completed, new Date('2026-12-16T09:30:00Z'));
    await addToOutbox(readyToShip, new Date('2026-12-16T10:00:00Z'));
    await relay.runOnce();
  });

  it('publishes the pending events in the order they were created', async () => {
    brokerBack();

    await expect(relay.runOnce()).resolves.toBe(3);

    expect(sender.send.mock.calls.map(([, routingKey]) => routingKey)).toEqual(['print.started', 'print.completed', 'print.ready_to_ship']);
  });

  it('marks every published event as sent', async () => {
    brokerBack();

    await relay.runOnce();

    expect(await unpublished()).toBe(0);
  });

  it('keeps the order when RabbitMQ drops again halfway', async () => {
    sender.send.mockReset().mockResolvedValueOnce(undefined).mockRejectedValue(new Error('channel closed'));
    await expect(relay.runOnce()).resolves.toBe(1);

    brokerBack();
    await relay.runOnce();

    expect(sender.send.mock.calls.map(([, routingKey]) => routingKey)).toEqual(['print.completed', 'print.ready_to_ship']);
    expect(await unpublished()).toBe(0);
  });
});

describe('OutboxRelay with an event that breaks the contract', () => {
  it('does not publish it and leaves it in the outbox', async () => {
    const event = printCompleted();
    event.data.quantity_printed = 0;
    await addToOutbox(event);

    await relay.runOnce();

    expect(sender.send).not.toHaveBeenCalled();
    expect(await unpublished()).toBe(1);
  });

  it('still publishes the valid events after it', async () => {
    const invalid = printCompleted();
    invalid.data.quantity_printed = 0;
    const valid = withId(printReadyToShip(), '33333333-3333-4333-8333-333333333333');
    await addToOutbox(invalid, new Date('2026-12-16T09:00:00Z'));
    await addToOutbox(valid, new Date('2026-12-16T09:00:01Z'));

    await expect(relay.runOnce()).resolves.toBe(1);

    expect(sender.send).toHaveBeenCalledWith('gifts4u.events', 'print.ready_to_ship', valid);
  });
});

describe('OutboxRelay batch size', () => {
  it('publishes at most batchSize events per round and the rest in the next round', async () => {
    for (const eventId of ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333']) {
      await addToOutbox(withId(printStarted(), eventId));
    }
    relay = new OutboxRelay(prisma, new EventPublisher(sender), 1000, 2);

    await expect(relay.runOnce()).resolves.toBe(2);
    await expect(relay.runOnce()).resolves.toBe(1);
  });
});

describe('OutboxRelay.start', () => {
  it('publishes waiting events in the background', async () => {
    await addToOutbox(printStarted());
    relay = new OutboxRelay(prisma, new EventPublisher(sender), 10);

    relay.start();
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(sender.send).toHaveBeenCalledTimes(1);
    expect(await unpublished()).toBe(0);
  });
});

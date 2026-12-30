/**
 * Tests for {@link OutboxRelay} (US-WS-11 AC1), with a real, migrated SQLite database and a fake sender.
 *
 * @module tests/messaging/OutboxRelay
 */
import { randomUUID } from 'node:crypto';
import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { EventPublisher, type MessageSender } from '../../src/messaging/EventPublisher.js';
import { OutboxRelay } from '../../src/messaging/OutboxRelay.js';
import { validOrderReceived } from './fixtures.js';

let prisma: PrismaClient;
let send: jest.Mock<MessageSender['send']>;
let relay: OutboxRelay;
let errorLog: jest.SpiedFunction<typeof console.error>;

/** Saves an order.received in the outbox, the way OrderService does. Returns its event_id. */
const addToOutbox = async (createdAt = new Date(), data: object = {}) => {
  const orderId = randomUUID();
  const row = await prisma.outboxEvent.create({
    data: {
      eventType: 'order.received',
      correlationId: orderId,
      payload: { ...validOrderReceived.data, order_id: orderId, ...data },
      createdAt,
    },
  });
  return row.eventId;
};

const unsent = () => prisma.outboxEvent.count({ where: { publishedAt: null } });
const sentIds = () => send.mock.calls.map(([, , event]) => event.event_id);

beforeAll(async () => {
  createTestDatabase('test-outbox-relay');
  prisma = (await import('../../src/lib/prisma.js')).prisma;
});

beforeEach(async () => {
  await prisma.outboxEvent.deleteMany();
  send = jest.fn<MessageSender['send']>(async () => {});
  relay = new OutboxRelay(prisma, new EventPublisher({ send }), 10, 2);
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
  it('publishes the message in its envelope on gifts4u.events and marks it as sent', async () => {
    const eventId = await addToOutbox(new Date('2026-12-30T10:00:00.000Z'));

    await expect(relay.runOnce()).resolves.toBe(1);

    const row = await prisma.outboxEvent.findUniqueOrThrow({ where: { eventId } });
    expect(send).toHaveBeenCalledWith('gifts4u.events', 'order.received', {
      event_id: eventId,
      event_type: 'order.received',
      event_version: 1,
      occurred_at: '2026-12-30T10:00:00.000Z',
      producer: 'WEBSHOP',
      correlation_id: row.correlationId,
      data: row.payload,
    });
    expect(row.publishedAt).toBeInstanceOf(Date);
  });

  it('does not publish a message twice', async () => {
    await addToOutbox();

    await relay.runOnce();
    await relay.runOnce();

    expect(send).toHaveBeenCalledTimes(1);
  });

  it('publishes the oldest first, at most one batch per round', async () => {
    const third = await addToOutbox(new Date('2026-12-30T10:00:03Z'));
    const first = await addToOutbox(new Date('2026-12-30T10:00:01Z'));
    const second = await addToOutbox(new Date('2026-12-30T10:00:02Z'));

    await expect(relay.runOnce()).resolves.toBe(2);
    await expect(relay.runOnce()).resolves.toBe(1);

    expect(sentIds()).toEqual([first, second, third]);
  });

  it('keeps the message when RabbitMQ does not take it, logs that once, and sends it later', async () => {
    const eventId = await addToOutbox();
    send.mockRejectedValue(new Error('No open RabbitMQ channel'));

    await expect(relay.runOnce()).resolves.toBe(0);
    await relay.runOnce();
    expect(await unsent()).toBe(1);
    expect(errorLog).toHaveBeenCalledTimes(1);

    send.mockReset().mockResolvedValue(undefined);
    await expect(relay.runOnce()).resolves.toBe(1);
    expect(sentIds()).toEqual([eventId]);
    expect(await unsent()).toBe(0);
  });

  it('does not send a message that breaks the contract, logs it once, and still sends the others', async () => {
    const broken = await addToOutbox(new Date('2026-12-30T10:00:01Z'), { items: [] });
    const valid = await addToOutbox(new Date('2026-12-30T10:00:02Z'));

    await relay.runOnce();
    await relay.runOnce();

    expect(sentIds()).toEqual([valid]);
    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(errorLog.mock.calls[0]?.[0]).toContain(broken);
    expect(await unsent()).toBe(1);
  });

  it('publishes in the background after start()', async () => {
    await addToOutbox();

    relay.start();
    for (let i = 0; i < 100 && (await unsent()) > 0; i++) await new Promise((resolve) => setTimeout(resolve, 20));

    expect(send).toHaveBeenCalledTimes(1);
    expect(await unsent()).toBe(0);
  });
});

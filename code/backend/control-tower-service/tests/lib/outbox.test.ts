/**
 * Integration tests for {@link publishOutbox}: saved commands out to RabbitMQ.
 *
 * Runs against a real SQLite database in `data/test-outbox.sqlite`, with a fake `publish` instead of RabbitMQ.
 *
 * @module tests/lib/outbox
 */
import { describe, it, expect, beforeEach, afterAll, jest } from '@jest/globals';
import { createTestDatabase, clearOrders } from '../helpers/testDatabase.js';
import { ORDER_ID } from '../helpers/events.js';
import type { Publish } from '../../src/lib/outbox.js';

createTestDatabase('test-outbox');

// Imported after the test database is created, because the client reads DATABASE_URL when it is loaded
const { prisma } = await import('../../src/lib/prisma.js');
const { publishOutbox } = await import('../../src/lib/outbox.js');

/** Saves a command in the outbox, as the action service does. */
const saveCommand = (eventId: string, createdAt: string) =>
  prisma.outboxEvent.create({
    data: { eventId, eventType: 'reprint.requested', correlationId: ORDER_ID, payload: { order_id: ORDER_ID }, createdAt: new Date(createdAt) },
  });

/** The envelopes a fake `publish` was called with, parsed back from JSON. */
const sentEnvelopes = (publish: jest.Mock<Publish>) => publish.mock.calls.map(([, content]) => JSON.parse(content.toString()));

beforeEach(async () => {
  await clearOrders(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Tests for US-CT-30: the commands of partner actions reach RabbitMQ (outbox pattern). */
describe('publishOutbox', () => {
  it('AC1: sends a saved command in its envelope, with the event type as routing key, and marks it as sent', async () => {
    await saveCommand('0c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f', '2026-12-09T15:00:00Z');
    const publish = jest.fn<Publish>(() => true);

    expect(await publishOutbox(publish)).toBe(1);

    expect(publish.mock.calls[0][0]).toBe('reprint.requested');
    // The envelope of products/api-message-design.md
    expect(sentEnvelopes(publish)).toEqual([
      {
        event_id: '0c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f',
        event_type: 'reprint.requested',
        event_version: 1,
        occurred_at: '2026-12-09T15:00:00.000Z',
        producer: 'CONTROL_TOWER',
        correlation_id: ORDER_ID,
        data: { order_id: ORDER_ID },
      },
    ]);
    expect(await prisma.outboxEvent.findFirst()).toMatchObject({ publishedAt: expect.any(Date) });
  });

  it('sends nothing twice', async () => {
    await saveCommand('0c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f', '2026-12-09T15:00:00Z');
    const publish = jest.fn<Publish>(() => true);

    await publishOutbox(publish);
    await publishOutbox(publish);

    expect(publish).toHaveBeenCalledTimes(1);
  });

  it('sends the oldest command first, and stops when RabbitMQ does not take one, so the rest goes next time', async () => {
    await saveCommand('2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e', '2026-12-09T15:01:00Z');
    await saveCommand('1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d', '2026-12-09T15:00:00Z');
    // RabbitMQ is full or down: it doesn't take the first command
    const refused = jest.fn<Publish>(() => false);

    expect(await publishOutbox(refused)).toBe(0);
    expect(refused).toHaveBeenCalledTimes(1);

    const publish = jest.fn<Publish>(() => true);
    expect(await publishOutbox(publish)).toBe(2);
    expect(sentEnvelopes(publish).map((envelope) => envelope.event_id)).toEqual([
      '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
      '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e',
    ]);
  });
});

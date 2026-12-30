/**
 * US-WS-12 AC2 and AC3: an order placed while RabbitMQ is down is confirmed, and its message is sent later.
 *
 * Everything is the real code, from `POST /orders` to the outbox relay and its sender. Only RabbitMQ is a fake channel,
 * so this also runs in CI. `ordersThroughBroker.test.ts` does the same with a real RabbitMQ.
 *
 * @module tests/integration/ordersWhileBrokerIsDown
 */
import { EventEmitter } from 'node:events';
import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, jest } from '@jest/globals';
import type { ChannelModel } from 'amqplib';
import type { Express } from 'express';
import request from 'supertest';
import { createTestDatabase } from '../helpers/testDatabase.js';
import { orderBody } from '../helpers/orderBody.js';
import { ChannelSender } from '../../src/messaging/ChannelSender.js';
import { EventPublisher } from '../../src/messaging/EventPublisher.js';
import { OutboxRelay } from '../../src/messaging/OutboxRelay.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';

/** The order_ids RabbitMQ has confirmed, in the order in which it received them. */
let received: string[];
let prisma: PrismaClient;
let app: Express;
let sender: ChannelSender;
let relay: OutboxRelay;

/** Connects the sender to a RabbitMQ that confirms `confirms` messages and then drops the connection. */
async function rabbitMQIsBack(confirms = Infinity): Promise<void> {
  const channel = Object.assign(new EventEmitter(), {
    publish(_exchange: string, _key: string, content: Buffer, _options: object, confirm: (error: Error | null) => void) {
      if (confirms-- > 0) {
        received.push(JSON.parse(content.toString()).correlation_id);
        confirm(null);
      } else {
        channel.emit('close');
        confirm(new Error('channel closed'));
      }
    },
  });
  await sender.open({ createConfirmChannel: async () => channel } as unknown as ChannelModel);
}

/** Places `count` orders one after the other and returns their order_ids. */
async function placeOrders(count: number): Promise<string[]> {
  const ids: string[] = [];
  for (let i = 1; i <= count; i++) {
    const res = await request(app).post('/orders').send(orderBody(i));
    expect(res.status).toBe(201);
    ids.push(res.body.order_id);
  }
  return ids;
}

const unsent = () => prisma.outboxEvent.count({ where: { publishedAt: null } });

beforeAll(async () => {
  createTestDatabase('test-orders-broker-down');
  prisma = (await import('../../src/lib/prisma.js')).prisma;
  ({ app } = await import('../../src/app.js'));
});

beforeEach(async () => {
  await prisma.outboxEvent.deleteMany();
  received = [];
  sender = new ChannelSender();
  relay = new OutboxRelay(prisma, new EventPublisher(sender));
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('placing an order while RabbitMQ is down (US-WS-12)', () => {
  it('confirms the order to the customer and keeps its message unsent (AC2)', async () => {
    const res = await request(app).post('/orders').send(orderBody());
    await relay.runOnce();

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ order_number: expect.stringMatching(/^G4U-\d{4}-\d{6}$/), payment_status: 'PAID' });
    const messages = await prisma.outboxEvent.findMany();
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ correlationId: res.body.order_id, publishedAt: null });
  });

  it('sends the waiting messages in the order they were placed once RabbitMQ is back, and marks them as sent (AC3)', async () => {
    const orders = await placeOrders(3);
    await relay.runOnce();
    expect(received).toEqual([]);

    await rabbitMQIsBack();
    await relay.runOnce();

    expect(received).toEqual(orders);
    expect(await unsent()).toBe(0);
  });

  it('keeps the order and sends nothing twice when RabbitMQ drops again halfway (AC3)', async () => {
    const orders = await placeOrders(3);

    await rabbitMQIsBack(1);
    await relay.runOnce();
    expect(received).toEqual(orders.slice(0, 1));
    expect(await unsent()).toBe(2);

    await rabbitMQIsBack();
    await relay.runOnce();
    expect(received).toEqual(orders);
    expect(await unsent()).toBe(0);
  });
});

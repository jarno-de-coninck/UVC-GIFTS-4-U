/**
 * US-WS-03 AC1 with a real RabbitMQ: a stock.level_changed that is published reaches `GET /products/{sku}`
 * within 30 seconds (WS-NFR001).
 *
 * Only runs when `RABBITMQ_TEST_URL` is set, because CI has no RabbitMQ. It uses its own temporary exchange and
 * queue, of the same type and with the same routing key as `gifts4u.events`, so a webshop that is running on the
 * same RabbitMQ never receives these test messages. Everything after the exchange is the real code: `consume()`,
 * `StockLevelConsumer` and the products route.
 *
 * @module tests/integration/stockWithin30Seconds
 */
import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import amqp, { type ChannelModel } from 'amqplib';
import request from 'supertest';
import type { Express } from 'express';
import { createTestDatabase } from '../helpers/testDatabase.js';
import { validStockLevelChanged } from '../messaging/fixtures.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';

const BROKER_URL = process.env.RABBITMQ_TEST_URL;
const describeWithBroker = BROKER_URL ? describe : describe.skip;

describeWithBroker('stock within 30 seconds through a real RabbitMQ (US-WS-03 AC1)', () => {
  const exchange = `webshop-test.events.${randomUUID()}`;
  const queue = `webshop-test.stock-levels.${randomUUID()}`;
  let connection: ChannelModel;
  let prisma: PrismaClient;
  let app: Express;
  let routingKey: string;
  let maxDelayMs: number;

  beforeAll(async () => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    createTestDatabase('test-stock-broker');
    prisma = (await import('../../src/lib/prisma.js')).prisma;
    ({ app } = await import('../../src/app.js'));
    const { stockLevelConsumer } = await import('../../src/consumers/index.js');
    const { consume } = await import('../../src/messaging/consume.js');
    const { RoutingKey } = await import('../../src/messaging/topology.js');
    ({ MAX_STOCK_DELAY_MS: maxDelayMs } = await import('../../src/consumers/StockLevelConsumer.js'));
    routingKey = RoutingKey.STOCK_LEVEL_CHANGED;

    connection = await amqp.connect(BROKER_URL!);
    const channel = await connection.createChannel();
    await channel.assertExchange(exchange, 'topic', { durable: false, autoDelete: true });
    await channel.assertQueue(queue, { exclusive: true });
    await channel.bindQueue(queue, exchange, routingKey);
    await channel.close();

    await consume(connection, queue, (message) => stockLevelConsumer.handle(message));
  }, 30_000);

  afterAll(async () => {
    // Closing the connection deletes the exclusive queue, and with it the auto-delete exchange
    await connection?.close();
    await prisma?.$disconnect();
    jest.restoreAllMocks();
  });

  it('shows the published stock in GET /products/{sku} within 30 seconds', async () => {
    const sku = 'MUG-WHT-330ML-001';
    const available = 100 + Math.floor(Math.random() * 900);
    const event = {
      ...validStockLevelChanged,
      event_id: randomUUID(),
      occurred_at: new Date().toISOString(),
      data: { ...validStockLevelChanged.data, sku, quantity_on_hand: available, quantity_reserved: 0, quantity_available: available },
    };

    const started = Date.now();
    const channel = await connection.createChannel();
    channel.publish(exchange, routingKey, Buffer.from(JSON.stringify(event)), { contentType: 'application/json' });
    await channel.close();

    let product: { stock_level?: number } = {};
    while (product.stock_level !== available && Date.now() - started < maxDelayMs) {
      product = (await request(app).get(`/products/${sku}`)).body;
      if (product.stock_level !== available) await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const elapsedMs = Date.now() - started;

    expect(product).toMatchObject({ sku, stock_level: available, in_stock: true, expected_delivery_days: 6 });
    expect(elapsedMs).toBeLessThan(maxDelayMs);
  }, 40_000);
});

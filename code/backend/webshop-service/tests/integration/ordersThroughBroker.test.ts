/**
 * US-WS-11 AC1 and US-WS-12 AC2-3 with a real RabbitMQ: orders arrive as `order.received`, also after the connection
 * was down.
 *
 * Only runs when `RABBITMQ_TEST_URL` is set, because CI has no RabbitMQ. It publishes to its own temporary exchange,
 * so services that are running on the same RabbitMQ never receive these test orders. The webshop connects through a
 * small proxy in this file: closing it cuts only this connection, so RabbitMQ itself keeps running.
 *
 * @module tests/integration/ordersThroughBroker
 */
import { randomUUID } from 'node:crypto';
import net from 'node:net';
import { describe, it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import amqp, { type ChannelModel } from 'amqplib';
import type { Express } from 'express';
import request from 'supertest';
import { createTestDatabase } from '../helpers/testDatabase.js';
import { orderBody } from '../helpers/orderBody.js';
import { RabbitMQConnection } from '../../src/lib/RabbitMQConnection.js';
import { ChannelSender } from '../../src/messaging/ChannelSender.js';
import { EventPublisher } from '../../src/messaging/EventPublisher.js';
import { OutboxRelay } from '../../src/messaging/OutboxRelay.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';

const BROKER_URL = process.env.RABBITMQ_TEST_URL;
const describeWithBroker = BROKER_URL ? describe : describe.skip;

/** Forwards a local port to RabbitMQ, so a test can cut the connection. */
class BrokerProxy {
  private server: net.Server | null = null;
  private port = 0;
  private readonly sockets = new Set<net.Socket>();

  constructor(private readonly target: URL) {}

  /** The URL of RabbitMQ through this proxy. */
  get url(): string {
    const url = new URL(this.target);
    url.hostname = '127.0.0.1';
    url.port = String(this.port);
    return url.toString();
  }

  /** Accepts connections, on the same port every time. */
  async open(): Promise<void> {
    const server = net.createServer((client) => {
      const broker = net.connect(Number(this.target.port || 5672), this.target.hostname);
      for (const socket of [client, broker]) {
        this.sockets.add(socket);
        socket.on('error', () => {});
        socket.on('close', () => {
          this.sockets.delete(socket);
          client.destroy();
          broker.destroy();
        });
      }
      client.pipe(broker).pipe(client);
    });
    await new Promise<void>((resolve, reject) => server.once('error', reject).listen(this.port, '127.0.0.1', resolve));
    this.port = (server.address() as net.AddressInfo).port;
    this.server = server;
  }

  /** Cuts every connection and refuses new ones. */
  async close(): Promise<void> {
    const server = this.server;
    this.server = null;
    if (!server) return;
    const closed = new Promise((resolve) => server.close(resolve));
    for (const socket of this.sockets) socket.destroy();
    await closed;
  }
}

/** Waits until `condition` is true, at most 15 seconds. */
async function until(condition: () => boolean | Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 15_000;
  while (!(await condition())) {
    if (Date.now() > deadline) throw new Error('Waited 15 s for RabbitMQ');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

describeWithBroker('orders through a real RabbitMQ (US-WS-11 AC1, US-WS-12 AC2-3)', () => {
  const exchange = `webshop-test.events.${randomUUID()}`;
  const received: string[] = [];
  let stopped = false;
  let receiver: ChannelModel;
  let proxy: BrokerProxy;
  let webshop: RabbitMQConnection;
  let relay: OutboxRelay;
  let prisma: PrismaClient;
  let app: Express;

  const placeOrder = async (quantity: number): Promise<string> => {
    const res = await request(app).post('/orders').send(orderBody(quantity));
    expect(res.status).toBe(201);
    return res.body.order_id;
  };
  const unsent = () => prisma.outboxEvent.count({ where: { publishedAt: null } });

  beforeAll(async () => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    createTestDatabase('test-orders-broker');
    prisma = (await import('../../src/lib/prisma.js')).prisma;
    ({ app } = await import('../../src/app.js'));

    // Stands in for the warehouse and the Control Tower
    receiver = await amqp.connect(BROKER_URL!);
    const channel = await receiver.createChannel();
    await channel.assertExchange(exchange, 'topic', { durable: false, autoDelete: true });
    const { queue } = await channel.assertQueue('', { exclusive: true });
    await channel.bindQueue(queue, exchange, 'order.received');
    await channel.consume(queue, (msg) => msg && received.push(JSON.parse(msg.content.toString()).data.order_id), { noAck: true });

    proxy = new BrokerProxy(new URL(BROKER_URL!));
    await proxy.open();
    const sender = new ChannelSender();
    webshop = new RabbitMQConnection(proxy.url, {
      // After the test the connection must not keep retrying
      connectFn: (url) => (stopped ? new Promise(() => {}) : amqp.connect(url)),
      retry: { initialDelayMs: 100, maxDelayMs: 500 },
      onConnect: (connection) => sender.open(connection),
    });
    await webshop.connect();

    const publisher = new EventPublisher({ send: (_exchange, key, message) => sender.send(exchange, key, message) });
    relay = new OutboxRelay(prisma, publisher, 50);
    relay.start();
  }, 30_000);

  afterAll(async () => {
    stopped = true;
    relay?.stop();
    await proxy?.close();
    // Closing the connection deletes the exclusive queue, and with it the auto-delete exchange
    await receiver?.close();
    await prisma?.$disconnect();
    jest.restoreAllMocks();
  });

  it('publishes an order, keeps the orders placed while the connection is down, and sends them in order later', async () => {
    const orders = [await placeOrder(1)];
    await until(async () => received.length === 1 && (await unsent()) === 0);

    await proxy.close();
    await until(() => !webshop.isConnected);
    for (const quantity of [2, 3, 4]) orders.push(await placeOrder(quantity));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(await unsent()).toBe(3);
    expect(received).toHaveLength(1);

    await proxy.open();
    await until(async () => received.length >= 4 && (await unsent()) === 0);

    expect(received).toEqual(orders);
  }, 45_000);
});

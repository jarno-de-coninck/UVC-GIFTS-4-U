/**
 * Unit tests for the order consumer in `server.ts`.
 *
 * `amqplib`, `handleOrderReceived` and the Express app are replaced by fakes, so no RabbitMQ
 * server, database or open port is needed. Importing
 * `server.ts` runs its setup once against the fake. The tests simulate
 * RabbitMQ delivering a message by calling the callback registered with
 * `channel.consume`.
 *
 * @module tests/server
 */
import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import type { Channel, ConsumeMessage, Replies } from 'amqplib';

/** Signature of the callback passed to `channel.consume`; the server's callback is async. */
type OnMessage = (msg: ConsumeMessage | null) => Promise<void>;

/** Fake AMQP channel recording every call the server makes. */
const channel = {
  assertExchange: jest.fn<Channel['assertExchange']>(),
  assertQueue: jest.fn<Channel['assertQueue']>(),
  bindQueue: jest.fn<Channel['bindQueue']>(),
  // Typed with the async callback the server passes in, so the tests can await it
  consume: jest.fn<(queue: string, onMessage: OnMessage) => Promise<Replies.Consume>>(),
  ack: jest.fn<Channel['ack']>(),
  nack: jest.fn<Channel['nack']>(),
};
/** Fake `amqp.connect`, resolving to a connection that hands out the fake channel. */
const connect = jest.fn(async () => ({ createChannel: async () => channel }));
jest.unstable_mockModule('amqplib', () => ({ default: { connect } }));

/** Fake handler, so these tests don't need a database. */
const handleOrderReceived = jest.fn<(event: unknown) => Promise<void>>();
jest.unstable_mockModule('../src/handleOrderReceived.js', () => ({ handleOrderReceived }));

/** Fake app, so importing server.ts doesn't open a port. */
jest.unstable_mockModule('../src/app.js', () => ({ app: { listen: jest.fn() } }));

jest.spyOn(console, 'log').mockImplementation(() => {});
jest.spyOn(console, 'error').mockImplementation(() => {});
// dotenv never overwrites a variable that is already set, so a local .env can't change this
process.env.RABBITMQ_URL = 'amqp://test';

// ESM mocks only apply to modules imported after the mock is registered
await import('../src/server.js');

/** Builds a fake RabbitMQ message with a JSON body. */
const fakeMessage = (body: unknown) => ({ content: Buffer.from(JSON.stringify(body)) }) as ConsumeMessage;

/** The callback the server registered with `channel.consume`, i.e. what RabbitMQ calls on delivery. */
const deliver: OnMessage = channel.consume.mock.calls[0][1];

/** Tests for the setup that runs on startup. */
describe('startup', () => {
  it('connects to the broker in RABBITMQ_URL', () => {
    expect(connect).toHaveBeenCalledWith('amqp://test');
  });

  it('binds its own durable queue to the webshop orders exchange', () => {
    expect(channel.assertExchange).toHaveBeenCalledWith('orders', 'fanout', { durable: true });
    expect(channel.assertQueue).toHaveBeenCalledWith('control-tower.orders', { durable: true });
    expect(channel.bindQueue).toHaveBeenCalledWith('control-tower.orders', 'orders', '');
  });

  it('starts consuming from its queue', () => {
    expect(channel.consume).toHaveBeenCalledWith('control-tower.orders', expect.any(Function));
  });
});

/** Tests for what happens when RabbitMQ delivers an order. */
describe('receiving an order', () => {
  /** An order.received event as described in products/api-message-design.md. */
  const event = { data: { order_id: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21', order_number: 'G4U-2026-000123' } };

  beforeEach(() => {
    channel.ack.mockClear();
    channel.nack.mockClear();
    handleOrderReceived.mockReset();
  });

  // The consume callback is async, so each test awaits it

  it('passes the parsed event to handleOrderReceived', async () => {
    await deliver(fakeMessage(event));

    expect(handleOrderReceived).toHaveBeenCalledWith(event);
  });

  it('acknowledges the message after the order is handled', async () => {
    const msg = fakeMessage(event);

    await deliver(msg);

    expect(channel.ack).toHaveBeenCalledWith(msg);
    expect(handleOrderReceived.mock.invocationCallOrder[0]).toBeLessThan(channel.ack.mock.invocationCallOrder[0]);
  });

  it('rejects the message without requeueing if saving fails, so the service keeps running', async () => {
    handleOrderReceived.mockRejectedValue(new Error('duplicate order number'));
    const msg = fakeMessage(event);

    await deliver(msg);

    expect(channel.nack).toHaveBeenCalledWith(msg, false, false);
    expect(channel.ack).not.toHaveBeenCalled();
  });

  it('rejects a message that is not valid JSON', async () => {
    const msg = { content: Buffer.from('not json') } as ConsumeMessage;

    await deliver(msg);

    expect(handleOrderReceived).not.toHaveBeenCalled();
    expect(channel.nack).toHaveBeenCalledWith(msg, false, false);
  });

  it('ignores a null message (consumer cancelled by RabbitMQ)', async () => {
    await deliver(null);

    expect(handleOrderReceived).not.toHaveBeenCalled();
    expect(channel.ack).not.toHaveBeenCalled();
    expect(channel.nack).not.toHaveBeenCalled();
  });
});

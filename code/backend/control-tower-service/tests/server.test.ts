/**
 * Unit tests for the order consumer in `server.ts`.
 *
 * `amqplib` is replaced by a fake, so no RabbitMQ server is needed. Importing
 * `server.ts` runs its setup once against the fake. The tests simulate
 * RabbitMQ delivering a message by calling the callback registered with
 * `channel.consume`.
 *
 * @module tests/server
 */
import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import type { Channel, ConsumeMessage } from 'amqplib';

/** Signature of the callback passed to `channel.consume`. */
type OnMessage = (msg: ConsumeMessage | null) => void;

/** Fake AMQP channel recording every call the server makes. */
const channel = {
  assertExchange: jest.fn<Channel['assertExchange']>(),
  assertQueue: jest.fn<Channel['assertQueue']>(),
  bindQueue: jest.fn<Channel['bindQueue']>(),
  consume: jest.fn<Channel['consume']>(),
  ack: jest.fn<Channel['ack']>(),
};
/** Fake `amqp.connect`, resolving to a connection that hands out the fake channel. */
const connect = jest.fn(async () => ({ createChannel: async () => channel }));
jest.unstable_mockModule('amqplib', () => ({ default: { connect } }));

const log = jest.spyOn(console, 'log').mockImplementation(() => {});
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
  beforeEach(() => {
    channel.ack.mockClear();
    log.mockClear();
  });

  it('logs the order as a parsed object', () => {
    deliver(fakeMessage({ id: '123', product: 'Printed mug', quantity: 2 }));

    expect(log).toHaveBeenCalledWith('Received order:', { id: '123', product: 'Printed mug', quantity: 2 });
  });

  it('acknowledges the message', () => {
    const msg = fakeMessage({ id: '123' });

    deliver(msg);

    expect(channel.ack).toHaveBeenCalledWith(msg);
  });

  it('ignores a null message (consumer cancelled by RabbitMQ)', () => {
    deliver(null);

    expect(log).not.toHaveBeenCalled();
    expect(channel.ack).not.toHaveBeenCalled();
  });
});

/**
 * Unit tests for the order consumer in `server.ts`.
 *
 * `amqplib`, `handleEvent` and the Express app are replaced by fakes, so no RabbitMQ
 * server, database or open port is needed. Importing
 * `server.ts` runs its setup once against the fake. The tests simulate
 * RabbitMQ delivering a message by calling the callback registered with
 * `channel.consume`.
 *
 * @module tests/server
 */
import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import { EventEmitter } from 'node:events';
import type { Channel, ConsumeMessage, Replies } from 'amqplib';
import { envelope, orderReceived } from './helpers/events.js';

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
/** Fake connection: an EventEmitter like amqplib's, so tests can emit 'close' and 'error'. */
const connection = Object.assign(new EventEmitter(), { createChannel: async () => channel });
/** Fake `amqp.connect`, resolving to the fake connection. */
const connect = jest.fn(async () => connection);
jest.unstable_mockModule('amqplib', () => ({ default: { connect } }));

/** Fake handler, so these tests don't need a database. */
const handleEvent = jest.fn<(event: unknown) => Promise<void>>();
jest.unstable_mockModule('../src/handleEvent.js', () => ({ handleEvent }));

/** Fake outbox, so importing server.ts doesn't start a timer that reads the database. */
jest.unstable_mockModule('../src/lib/outbox.js', () => ({ startOutbox: jest.fn() }));

/** Fake B2B emails, so a test can see they are sent on a shutdown. */
const sendAllB2bAlerts = jest.fn(async () => {});
jest.unstable_mockModule('../src/lib/b2bAlerts.js', () => ({ sendAllB2bAlerts }));

/** Fake app, so importing server.ts doesn't open a port. */
jest.unstable_mockModule('../src/app.js', () => ({ app: { listen: jest.fn() } }));

jest.spyOn(console, 'log').mockImplementation(() => {});
const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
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

  it('binds its own durable queue with # to the topic exchange of all partners', () => {
    expect(channel.assertExchange).toHaveBeenCalledWith('gifts4u.events', 'topic', { durable: true });
    expect(channel.assertQueue).toHaveBeenCalledWith('control-tower.events', { durable: true });
    expect(channel.bindQueue).toHaveBeenCalledWith('control-tower.events', 'gifts4u.events', '#');
  });

  it('consumes both queues with the same callback', () => {
    // deliver is the callback of the orders queue, so every test below also covers the events queue
    expect(channel.consume).toHaveBeenCalledWith('control-tower.events', deliver);
  });
});

/** Tests for what happens when RabbitMQ delivers an order. */
describe('receiving an order', () => {
  /** An order.received message as described in products/api-message-design.md. */
  const event = envelope('order.received', orderReceived);

  beforeEach(() => {
    channel.ack.mockClear();
    channel.nack.mockClear();
    handleEvent.mockReset();
  });

  // The consume callback is async, so each test awaits it

  it('passes the parsed event to handleEvent', async () => {
    await deliver(fakeMessage(event));

    expect(handleEvent).toHaveBeenCalledWith(event);
  });

  it('acknowledges the message after the order is handled', async () => {
    const msg = fakeMessage(event);

    await deliver(msg);

    expect(channel.ack).toHaveBeenCalledWith(msg);
    expect(handleEvent.mock.invocationCallOrder[0]).toBeLessThan(channel.ack.mock.invocationCallOrder[0]);
  });

  it('rejects the message without requeueing if saving fails, so the service keeps running', async () => {
    handleEvent.mockRejectedValue(new Error('duplicate order number'));
    const msg = fakeMessage(event);

    await deliver(msg);

    expect(channel.nack).toHaveBeenCalledWith(msg, false, false);
    expect(channel.ack).not.toHaveBeenCalled();
  });

  it('AC6: logs why a message is rejected', async () => {
    const error = new Error('invalid event');
    handleEvent.mockRejectedValue(error);

    await deliver(fakeMessage(event));

    expect(consoleError).toHaveBeenCalledWith('Could not process event, message rejected:', error);
  });

  it('rejects a message that is not valid JSON', async () => {
    const msg = { content: Buffer.from('not json') } as ConsumeMessage;

    await deliver(msg);

    expect(handleEvent).not.toHaveBeenCalled();
    expect(channel.nack).toHaveBeenCalledWith(msg, false, false);
  });

  it('ignores a null message (consumer cancelled by RabbitMQ)', async () => {
    await deliver(null);

    expect(handleEvent).not.toHaveBeenCalled();
    expect(channel.ack).not.toHaveBeenCalled();
    expect(channel.nack).not.toHaveBeenCalled();
  });
});

/** Tests for US-CT-43 AC2: Docker restarts the service when RabbitMQ goes away. */
describe('losing the RabbitMQ connection', () => {
  beforeEach(() => {
    consoleError.mockClear();
  });

  it('AC2: stops with exit code 1 when the connection closes, so Docker restarts it', () => {
    // A fake exit, so the test run itself keeps going
    const exit = jest.spyOn(process, 'exit').mockImplementation(() => undefined as never);

    connection.emit('close');

    expect(exit).toHaveBeenCalledWith(1);
    expect(consoleError).toHaveBeenCalledWith('RabbitMQ connection closed, stopping so the service is restarted');
    exit.mockRestore();
  });

  it('logs a connection error instead of crashing on it', () => {
    const error = new Error('Connection reset by peer');

    // An 'error' event without a listener would crash Node with an unhandled error
    expect(() => connection.emit('error', error)).not.toThrow();
    expect(consoleError).toHaveBeenCalledWith('RabbitMQ connection error:', error);
  });
});

/** Tests for US-CT-26 AC1: a restart doesn't lose the B2B emails that wait for their 30 seconds. */
describe('stopping the service', () => {
  it('AC1: sends the waiting B2B emails before it stops on SIGTERM, as Docker sends it', async () => {
    const exit = jest.spyOn(process, 'exit').mockImplementation(() => undefined as never);

    process.emit('SIGTERM', 'SIGTERM');
    // Lets the emails be sent before checking the exit
    await new Promise(setImmediate);

    expect(sendAllB2bAlerts).toHaveBeenCalled();
    expect(exit).toHaveBeenCalledWith(0);
    expect(sendAllB2bAlerts.mock.invocationCallOrder[0]).toBeLessThan(exit.mock.invocationCallOrder[0]);
    exit.mockRestore();
  });
});

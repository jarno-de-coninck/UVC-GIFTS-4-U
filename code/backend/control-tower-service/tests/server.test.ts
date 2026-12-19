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
import { jest, describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { EventEmitter } from 'node:events';
import type { Channel, ConsumeMessage, Replies } from 'amqplib';
import { envelope, exceptionInfo, orderReceived } from './helpers/events.js';

/** Signature of the callback passed to `channel.consume`; the server's callback is async. */
type OnMessage = (msg: ConsumeMessage | null) => Promise<void>;

/** Fake AMQP channel recording every call the server makes. */
const channel = {
  assertExchange: jest.fn<Channel['assertExchange']>(),
  assertQueue: jest.fn<Channel['assertQueue']>(),
  bindQueue: jest.fn<Channel['bindQueue']>(),
  prefetch: jest.fn<Channel['prefetch']>(),
  // Typed with the async callback the server passes in, so the tests can await it
  consume: jest.fn<(queue: string, onMessage: OnMessage) => Promise<Replies.Consume>>(),
  ack: jest.fn<Channel['ack']>(),
  sendToQueue: jest.fn<Channel['sendToQueue']>(),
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

/** Fake lead time checks, for the same reason. */
const startLeadTimeChecks = jest.fn();
jest.unstable_mockModule('../src/leadTime.js', () => ({ startLeadTimeChecks }));

/** Fake B2B emails, so a test can see they are sent on a shutdown. */
const sendAllB2bAlerts = jest.fn(async () => {});
jest.unstable_mockModule('../src/lib/b2bAlerts.js', () => ({ sendAllB2bAlerts }));

/** Fake app, so importing server.ts doesn't open a port. */
const listen = jest.fn<(port: string | number, onListening: (error?: Error) => void) => void>();
jest.unstable_mockModule('../src/app.js', () => ({ app: { listen } }));

jest.spyOn(console, 'log').mockImplementation(() => {});
const consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => {});
const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
// dotenv never overwrites a variable that is already set, so a local .env can't change this
process.env.RABBITMQ_URL = 'amqp://test';

// RabbitMQ is not available for the first two tries, so the server starts without it (US-CT-40 AC5).
// setImmediate stays real, to wait for the import below
jest.useFakeTimers({ doNotFake: ['setImmediate'] });
const unavailable = new Error('connect ECONNREFUSED');
connect.mockRejectedValueOnce(unavailable).mockRejectedValueOnce(unavailable);

// ESM mocks only apply to modules imported after the mock is registered
const started = import('../src/server.js');
while (connect.mock.calls.length === 0) await new Promise(setImmediate);

/** What the server had done after the first failed try, and how often it had tried just before and right after the pause of 5 seconds. */
const withoutRabbitMQ = { listens: listen.mock.calls.length, consumers: channel.consume.mock.calls.length, triesBeforePause: 0, triesAfterPause: 0 };
await jest.advanceTimersByTimeAsync(4999);
withoutRabbitMQ.triesBeforePause = connect.mock.calls.length;
await jest.advanceTimersByTimeAsync(1);
withoutRabbitMQ.triesAfterPause = connect.mock.calls.length;
// The third try succeeds
await jest.advanceTimersByTimeAsync(5000);
await started;
jest.useRealTimers();
/** The warnings of the startup, kept because later tests clear the mock. */
const startupWarnings = [...consoleWarn.mock.calls];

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

  it('US-CT-29 AC2: starts the hourly lead time checks', () => {
    expect(startLeadTimeChecks).toHaveBeenCalledTimes(1);
  });

  it('starts consuming from its queue', () => {
    expect(channel.consume).toHaveBeenCalledWith('control-tower.orders', expect.any(Function));
  });

  it('binds its own durable queue with # to the topic exchange of all partners', () => {
    expect(channel.assertExchange).toHaveBeenCalledWith('gifts4u.events', 'topic', { durable: true });
    expect(channel.assertQueue).toHaveBeenCalledWith('control-tower.events', { durable: true });
    expect(channel.bindQueue).toHaveBeenCalledWith('control-tower.events', 'gifts4u.events', '#');
  });

  it('stops when the port is already in use, instead of taking events without an API', () => {
    const [, onListening] = listen.mock.calls[0];
    const inUse = new Error('listen EADDRINUSE: address already in use :::4007');

    expect(() => onListening(inUse)).toThrow(inUse);
    expect(() => onListening()).not.toThrow();
  });

  it('US-CT-40 AC2: takes one message at a time from both queues together before it starts consuming, so a backlog is handled in the order it was sent', () => {
    // true: shared by both queues, so a status can't overtake its order while the order is tried again
    expect(channel.prefetch).toHaveBeenCalledWith(1, true);
    // prefetch only applies to consumers that start after it
    expect(channel.prefetch.mock.invocationCallOrder[0]).toBeLessThan(Math.min(...channel.consume.mock.invocationCallOrder));
  });

  it('consumes both queues with the same callback', () => {
    // deliver is the callback of the orders queue, so every test below also covers the events queue
    expect(channel.consume).toHaveBeenCalledWith('control-tower.events', deliver);
  });
});

/** Tests for US-CT-40 AC5: the Control Tower starts and shows the saved orders while RabbitMQ is not available. */
describe('starting without RabbitMQ', () => {
  it('AC5: starts the API right away, before there is a connection', () => {
    expect(withoutRabbitMQ.listens).toBe(1);
    expect(withoutRabbitMQ.consumers).toBe(0);
  });

  it('AC5: tries again every 5 seconds until RabbitMQ is available, then receives the events', () => {
    expect(withoutRabbitMQ.triesBeforePause).toBe(1);
    expect(withoutRabbitMQ.triesAfterPause).toBe(2);
    expect(connect).toHaveBeenCalledTimes(3);
    expect(channel.consume).toHaveBeenCalledTimes(2);
  });

  it('AC5: logs every failed try with the reason', () => {
    const warning = ['RabbitMQ is not available, trying again in 5 seconds:', unavailable];
    expect(startupWarnings).toEqual([warning, warning]);
  });

  it('AC5: opens the port only once', () => {
    expect(listen).toHaveBeenCalledTimes(1);
  });
});

/** Tests for what happens when RabbitMQ delivers an order. */
describe('receiving an order', () => {
  /** An order.received message as described in products/api-message-design.md. */
  const event = envelope('order.received', orderReceived);

  beforeEach(() => {
    channel.ack.mockClear();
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

  it('ignores a null message (consumer cancelled by RabbitMQ)', async () => {
    await deliver(null);

    expect(handleEvent).not.toHaveBeenCalled();
    expect(channel.ack).not.toHaveBeenCalled();
  });
});

/** Tests for US-CT-40 AC4: an event that fails is tried again, and moves to the dead-letter queue when it keeps failing. */
describe('an event that fails', () => {
  const msg = fakeMessage(envelope('order.received', orderReceived));

  /** Delivers a message and skips the pauses between the retries. */
  async function deliverWithRetries(message: ConsumeMessage): Promise<void> {
    const delivered = deliver(message);
    await jest.runAllTimersAsync();
    await delivered;
  }

  beforeEach(() => {
    jest.useFakeTimers();
    channel.ack.mockClear();
    channel.sendToQueue.mockClear();
    consoleWarn.mockClear();
    handleEvent.mockReset();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('is processed on a retry when the problem has passed', async () => {
    handleEvent.mockRejectedValueOnce(new Error('database is locked'));

    await deliverWithRetries(msg);

    expect(handleEvent).toHaveBeenCalledTimes(2);
    expect(channel.sendToQueue).not.toHaveBeenCalled();
    expect(channel.ack).toHaveBeenCalledTimes(1);
  });

  it('waits a second before a retry, and is not acknowledged in the meantime, so the next event waits too', async () => {
    handleEvent.mockRejectedValueOnce(new Error('database is locked'));

    const delivered = deliver(msg);
    await jest.advanceTimersByTimeAsync(999);
    expect(handleEvent).toHaveBeenCalledTimes(1);
    expect(channel.ack).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(1);
    await delivered;
    expect(handleEvent).toHaveBeenCalledTimes(2);
  });

  it('moves to the dead-letter queue with the reason after 3 retries', async () => {
    handleEvent.mockRejectedValue(new Error('invalid event'));

    await deliverWithRetries(msg);

    // The first try and 3 retries
    expect(handleEvent).toHaveBeenCalledTimes(4);
    expect(channel.sendToQueue).toHaveBeenCalledTimes(1);
    expect(channel.sendToQueue).toHaveBeenCalledWith('control-tower.dead-letter', msg.content, {
      persistent: true,
      headers: { reason: 'Error: invalid event' },
    });
    // Only then removed from its own queue, so a crash in between can't lose it
    expect(channel.ack).toHaveBeenCalledWith(msg);
    expect(channel.sendToQueue.mock.invocationCallOrder[0]).toBeLessThan(channel.ack.mock.invocationCallOrder[0]);
  });

  it('makes sure the durable dead-letter queue exists before every move, as it can be deleted in the meantime', async () => {
    handleEvent.mockRejectedValue(new Error('invalid event'));
    channel.assertQueue.mockClear();

    await deliverWithRetries(msg);

    expect(channel.assertQueue).toHaveBeenCalledWith('control-tower.dead-letter', { durable: true });
    expect(channel.assertQueue.mock.invocationCallOrder[0]).toBeLessThan(channel.sendToQueue.mock.invocationCallOrder[0]);
  });

  it('shortens a very long reason, because RabbitMQ closes the connection on a header that is too large', async () => {
    handleEvent.mockRejectedValue(new Error('x'.repeat(100_000)));

    await deliverWithRetries(msg);

    expect(channel.sendToQueue.mock.calls[0][2]?.headers.reason).toHaveLength(1000);
  });

  it('logs every retry, and why it was moved', async () => {
    const error = new Error('invalid event');
    handleEvent.mockRejectedValue(error);

    await deliverWithRetries(msg);

    expect(consoleWarn.mock.calls).toEqual([1, 2, 3].map((retry) => [`Could not process event, retry ${retry} of 3:`, error]));
    expect(consoleError).toHaveBeenCalledWith('Could not process event, message moved to "control-tower.dead-letter":', error);
  });

  it('moves a message that is not valid JSON too', async () => {
    const broken = { content: Buffer.from('not json') } as ConsumeMessage;

    await deliverWithRetries(broken);

    expect(handleEvent).not.toHaveBeenCalled();
    expect(channel.sendToQueue).toHaveBeenCalledWith('control-tower.dead-letter', broken.content, expect.anything());
    expect(channel.ack).toHaveBeenCalledWith(broken);
  });

  it('lets the events after it continue', async () => {
    handleEvent.mockRejectedValue(new Error('invalid event'));
    await deliverWithRetries(msg);
    handleEvent.mockReset();
    const next = fakeMessage(envelope('order.received', orderReceived));

    await deliverWithRetries(next);

    expect(handleEvent).toHaveBeenCalledTimes(1);
    expect(channel.ack).toHaveBeenLastCalledWith(next);
  });
});

/**
 * Delivers a backlog as RabbitMQ does after a restart, through the server's real callback.
 * With a prefetch of 1 RabbitMQ sends the next message only after the previous one is acked, i.e. after `deliver` finished;
 * without a prefetch it sends them all at once.
 */
async function deliverBacklog(messages: ConsumeMessage[], prefetch?: number): Promise<void> {
  if (prefetch === 1) {
    for (const msg of messages) await deliver(msg);
  } else {
    await Promise.all(messages.map((msg) => deliver(msg)));
  }
}

/** Tests for US-CT-40 AC2: the events that waited in the queue while the Control Tower was stopped. */
describe('a backlog after a restart', () => {
  /** The event types in the order handleEvent finished them. */
  let finished: string[];
  /** An order, and right after it an out of stock that needs the order to be saved first. */
  const backlog = () => [
    fakeMessage(envelope('order.received', orderReceived)),
    fakeMessage(envelope('stock.out_of_stock', { order_id: orderReceived.order_id, ...exceptionInfo('OUT_OF_STOCK', 'QUANTITY') }, 'WAREHOUSE')),
  ];

  beforeEach(() => {
    finished = [];
    // The order takes longer to save than the out of stock, e.g. because the database is busy
    handleEvent.mockReset().mockImplementation(async (event) => {
      const { event_type } = event as { event_type: string };
      if (event_type === 'order.received') await new Promise((resolve) => setTimeout(resolve, 20));
      finished.push(event_type);
    });
  });

  it('AC2: with the prefetch the server sets, the out of stock waits until the slow order is saved', async () => {
    await deliverBacklog(backlog(), channel.prefetch.mock.calls[0][0]);

    expect(finished).toEqual(['order.received', 'stock.out_of_stock']);
  });

  it('without a prefetch, the out of stock overtakes the slow order, so it would find no order to add the exception to', async () => {
    await deliverBacklog(backlog());

    expect(finished).toEqual(['stock.out_of_stock', 'order.received']);
  });
});

/** Tests for US-CT-43 AC2: Docker restarts the service when RabbitMQ goes away. */
describe('losing the RabbitMQ connection', () => {
  beforeEach(() => {
    consoleError.mockClear();
  });

  it('AC2: stops with exit code 1 when the connection closes, so Docker restarts it', async () => {
    // A fake exit, so the test run itself keeps going
    const exit = jest.spyOn(process, 'exit').mockImplementation(() => undefined as never);

    connection.emit('close');
    // Lets the waiting B2B emails be sent before checking the exit
    await new Promise(setImmediate);

    expect(exit).toHaveBeenCalledWith(1);
    expect(consoleError).toHaveBeenCalledWith('RabbitMQ connection closed, stopping so the service is restarted');
    exit.mockRestore();
  });

  it('US-CT-26 AC1: sends the waiting B2B emails before it stops, as they don\'t need RabbitMQ', async () => {
    sendAllB2bAlerts.mockClear();
    const exit = jest.spyOn(process, 'exit').mockImplementation(() => undefined as never);

    connection.emit('close');
    await new Promise(setImmediate);

    expect(sendAllB2bAlerts).toHaveBeenCalled();
    expect(sendAllB2bAlerts.mock.invocationCallOrder[0]).toBeLessThan(exit.mock.invocationCallOrder[0]);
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
    sendAllB2bAlerts.mockClear();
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

/**
 * Unit tests for {@link consume} (US-HK-11 AC2).
 *
 * A fake channel captures the consume callback, so the tests can deliver
 * messages themselves without RabbitMQ.
 *
 * @module tests/messaging/consume
 */
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import { consume, type MessageHandler } from '../../src/messaging/consume.js';
import { fakeChannel, message } from '../helpers/fakeChannel.js';

let fake: ReturnType<typeof fakeChannel>;

/** Starts consuming on the fake channel, without the wait before a requeue unless a test asks for it. */
const startConsuming = (handler: MessageHandler, retryDelayMs = 0) =>
  consume(fake.connection, 'hk-export.restock-orders', handler, retryDelayMs);

/** A handler that fails like a database that is briefly unavailable. */
const failingHandler: MessageHandler = async () => {
  throw new Error('database error');
};

beforeEach(() => {
  fake = fakeChannel();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('consume', () => {
  it('consumes the given queue one message at a time', async () => {
    await startConsuming(async () => {});

    expect(fake.channel.consume).toHaveBeenCalledWith('hk-export.restock-orders', expect.any(Function));
    expect(fake.channel.prefetch).toHaveBeenCalledWith(1);
  });

  it('passes the parsed JSON body to the handler', async () => {
    const handler = jest.fn<MessageHandler>(async () => {});
    await startConsuming(handler);

    await fake.deliver(message('{"event_type":"restock.ordered"}'));

    expect(handler).toHaveBeenCalledWith({ event_type: 'restock.ordered' });
  });

  it('acks a message only after the handler has finished', async () => {
    let finishHandler!: () => void;
    await startConsuming(() => new Promise<void>((resolve) => (finishHandler = resolve)));
    const msg = message('{}');

    const delivery = fake.deliver(msg);
    expect(fake.channel.ack).not.toHaveBeenCalled();

    finishHandler();
    await delivery;
    expect(fake.channel.ack).toHaveBeenCalledWith(msg);
  });

  it('requeues a message once when the handler fails', async () => {
    await startConsuming(failingHandler);
    const msg = message('{}');

    await fake.deliver(msg);

    expect(fake.channel.ack).not.toHaveBeenCalled();
    expect(fake.channel.nack).toHaveBeenCalledWith(msg, false, true);
  });

  it('waits 2 seconds by default before requeueing, so a short problem has time to pass', async () => {
    jest.useFakeTimers();
    await consume(fake.connection, 'hk-export.restock-orders', failingHandler);
    const msg = message('{}');

    const delivery = fake.deliver(msg);
    await jest.advanceTimersByTimeAsync(1999);
    expect(fake.channel.nack).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(1);
    await delivery;
    expect(fake.channel.nack).toHaveBeenCalledWith(msg, false, true);
  });

  it('does not crash when the channel closed while the message waited', async () => {
    fake.channel.nack.mockImplementation(() => {
      throw new Error('Channel closed');
    });
    await startConsuming(failingHandler);

    await expect(fake.deliver(message('{}'))).resolves.toBeUndefined();
  });

  it('drops a message without requeueing when the handler fails again on its redelivery', async () => {
    await startConsuming(failingHandler);
    const msg = message('{}', true);

    await fake.deliver(msg);

    expect(fake.channel.ack).not.toHaveBeenCalled();
    expect(fake.channel.nack).toHaveBeenCalledWith(msg, false, false);
  });

  it('acks a redelivered message that the handler handles', async () => {
    await startConsuming(async () => {});
    const msg = message('{}', true);

    await fake.deliver(msg);

    expect(fake.channel.ack).toHaveBeenCalledWith(msg);
  });

  it('drops a message that is not JSON without calling the handler or requeueing it', async () => {
    const handler = jest.fn<MessageHandler>(async () => {});
    await startConsuming(handler);
    const msg = message('not json');

    await fake.deliver(msg);

    expect(handler).not.toHaveBeenCalled();
    expect(fake.channel.nack).toHaveBeenCalledWith(msg, false, false);
  });

  it('ignores the null message RabbitMQ sends when the consumer is cancelled', async () => {
    const handler = jest.fn<MessageHandler>(async () => {});
    await startConsuming(handler);

    await fake.deliver(null);

    expect(handler).not.toHaveBeenCalled();
    expect(fake.channel.ack).not.toHaveBeenCalled();
  });
});

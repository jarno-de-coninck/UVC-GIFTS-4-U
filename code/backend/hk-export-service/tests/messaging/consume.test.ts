/**
 * Unit tests for {@link consume}.
 *
 * A mocked channel captures the consume callback, so the tests can deliver
 * messages themselves without RabbitMQ.
 *
 * @module tests/messaging/consume
 */
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import type { ChannelModel, ConsumeMessage } from 'amqplib';
import { consume, type MessageHandler } from '../../src/messaging/consume.js';

type OnMessage = (msg: ConsumeMessage | null) => Promise<void>;

let channel: {
  prefetch: jest.Mock<() => Promise<void>>;
  consume: jest.Mock<(queue: string, onMessage: OnMessage) => Promise<void>>;
  ack: jest.Mock<(msg: ConsumeMessage) => void>;
  nack: jest.Mock<(msg: ConsumeMessage, allUpTo?: boolean, requeue?: boolean) => void>;
};
let deliver: OnMessage;

const message = (body: string) => ({ content: Buffer.from(body) }) as ConsumeMessage;

/** Starts consuming on the mocked channel and keeps the callback in `deliver`. */
const startConsuming = async (handler: MessageHandler) => {
  const connection = { createChannel: async () => channel } as unknown as ChannelModel;
  await consume(connection, 'hk-export.restock-orders', handler);
  deliver = channel.consume.mock.calls[0]![1];
};

beforeEach(() => {
  channel = {
    prefetch: jest.fn(async () => {}),
    consume: jest.fn(async () => {}),
    ack: jest.fn(),
    nack: jest.fn(),
  };
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('consume', () => {
  it('consumes the given queue one message at a time', async () => {
    await startConsuming(async () => {});

    expect(channel.consume).toHaveBeenCalledWith('hk-export.restock-orders', expect.any(Function));
    expect(channel.prefetch).toHaveBeenCalledWith(1);
  });

  it('passes the parsed JSON body to the handler', async () => {
    const handler = jest.fn<MessageHandler>(async () => {});
    await startConsuming(handler);

    await deliver(message('{"event_type":"restock.ordered"}'));

    expect(handler).toHaveBeenCalledWith({ event_type: 'restock.ordered' });
  });

  it('acks a message only after the handler has finished', async () => {
    let finishHandler!: () => void;
    await startConsuming(() => new Promise<void>((resolve) => (finishHandler = resolve)));
    const msg = message('{}');

    const delivery = deliver(msg);
    expect(channel.ack).not.toHaveBeenCalled();

    finishHandler();
    await delivery;
    expect(channel.ack).toHaveBeenCalledWith(msg);
  });

  it('drops a message without requeueing when the handler fails', async () => {
    await startConsuming(async () => {
      throw new Error('database error');
    });
    const msg = message('{}');

    await deliver(msg);

    expect(channel.ack).not.toHaveBeenCalled();
    expect(channel.nack).toHaveBeenCalledWith(msg, false, false);
  });

  it('drops a message that is not JSON without calling the handler', async () => {
    const handler = jest.fn<MessageHandler>(async () => {});
    await startConsuming(handler);
    const msg = message('not json');

    await deliver(msg);

    expect(handler).not.toHaveBeenCalled();
    expect(channel.nack).toHaveBeenCalledWith(msg, false, false);
  });

  it('ignores the null message RabbitMQ sends when the consumer is cancelled', async () => {
    const handler = jest.fn<MessageHandler>(async () => {});
    await startConsuming(handler);

    await deliver(null);

    expect(handler).not.toHaveBeenCalled();
    expect(channel.ack).not.toHaveBeenCalled();
  });
});

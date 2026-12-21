import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import type { ChannelModel, ConsumeMessage } from 'amqplib';
import { consume } from '../../src/messaging/consume.js';

function createMockChannel() {
  let onMessage: ((msg: ConsumeMessage | null) => Promise<void>) | undefined;

  const channel = {
    prefetch: jest.fn(async () => ({})),
    consume: jest.fn(async (_queue: string, cb: (msg: ConsumeMessage | null) => Promise<void>) => {
      onMessage = cb;
      return { consumerTag: 'tag-1' };
    }),
    ack: jest.fn(),
    nack: jest.fn(),
  };

  const connection = {
    createChannel: jest.fn(async () => channel),
  } as unknown as ChannelModel;

  return {
    connection,
    channel,

    deliver: async (payload: string, redelivered = false) => {
      const msg = {
        content: Buffer.from(payload),
        fields: { redelivered },
      } as ConsumeMessage;

      await onMessage?.(msg);
      return msg;
    },

    cancel: async () => onMessage?.(null),
  };
}

describe('consume', () => {
  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('handles one message at a time', async () => {
    const { connection, channel } = createMockChannel();

    await consume(connection, 'webshop.stock-levels', jest.fn<(m: unknown) => Promise<void>>());

    expect(channel.prefetch).toHaveBeenCalledWith(1);
  });

  it('parses JSON and acknowledges a successfully handled message', async () => {
    const { connection, channel, deliver } = createMockChannel();
    const handler = jest.fn<(m: unknown) => Promise<void>>().mockResolvedValue(undefined);

    await consume(connection, 'webshop.stock-levels', handler);

    const msg = await deliver(JSON.stringify({ sku: 'MUG-WHT-330ML-001' }));

    expect(handler).toHaveBeenCalledWith({ sku: 'MUG-WHT-330ML-001' });
    expect(channel.ack).toHaveBeenCalledWith(msg);
    expect(channel.nack).not.toHaveBeenCalled();
  });

  it('drops invalid JSON without requeueing', async () => {
    const { connection, channel, deliver } = createMockChannel();
    const handler = jest.fn<(m: unknown) => Promise<void>>();

    await consume(connection, 'webshop.stock-levels', handler);

    const msg = await deliver('{not-json');

    expect(handler).not.toHaveBeenCalled();
    expect(channel.nack).toHaveBeenCalledWith(msg, false, false);
  });

  it('requeues a failed message once and drops it after a second failure', async () => {
    const { connection, channel, deliver } = createMockChannel();
    const handler = jest.fn<(m: unknown) => Promise<void>>()
      .mockRejectedValue(new Error('database is locked'));

    await consume(connection, 'webshop.stock-levels', handler, 0);

    const firstMessage = await deliver(JSON.stringify({ sku: 'MUG-WHT-330ML-001' }));

    expect(channel.nack).toHaveBeenCalledWith(firstMessage, false, true);

    const secondMessage = await deliver(JSON.stringify({ sku: 'MUG-WHT-330ML-001' }), true);

    expect(channel.nack).toHaveBeenCalledWith(secondMessage, false, false);
    expect(channel.nack).toHaveBeenCalledTimes(2);
    expect(channel.ack).not.toHaveBeenCalled();
  });

  it('acknowledges a message when the retry succeeds', async () => {
    const { connection, channel, deliver } = createMockChannel();

    const handler = jest.fn<(m: unknown) => Promise<void>>()
      .mockRejectedValueOnce(new Error('database is locked'))
      .mockResolvedValueOnce(undefined);

    await consume(connection, 'webshop.stock-levels', handler, 0);

    const firstMessage = await deliver(JSON.stringify({ sku: 'MUG-WHT-330ML-001' }));

    expect(channel.nack).toHaveBeenCalledWith(firstMessage, false, true);

    const secondMessage = await deliver(JSON.stringify({ sku: 'MUG-WHT-330ML-001' }), true);

    expect(channel.ack).toHaveBeenCalledWith(secondMessage);
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('waits 2 seconds before requeueing by default', async () => {
    jest.useFakeTimers();

    const { connection, channel, deliver } = createMockChannel();
    const handler = jest.fn<(m: unknown) => Promise<void>>()
      .mockRejectedValue(new Error('database is locked'));

    await consume(connection, 'webshop.stock-levels', handler);

    const delivery = deliver(JSON.stringify({ sku: 'MUG-WHT-330ML-001' }));

    await jest.advanceTimersByTimeAsync(1999);
    expect(channel.nack).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(1);

    const msg = await delivery;

    expect(channel.nack).toHaveBeenCalledWith(msg, false, true);
  });

  it('does not crash when the channel closes during retry', async () => {
    const { connection, channel, deliver } = createMockChannel();

    channel.nack.mockImplementation(() => {
      throw new Error('Channel closed');
    });

    const handler = jest.fn<(m: unknown) => Promise<void>>()
      .mockRejectedValue(new Error('database error'));

    await consume(connection, 'webshop.stock-levels', handler, 0);

    await expect(deliver('{}')).resolves.toBeDefined();
  });

  it('ignores null messages when the consumer is cancelled', async () => {
    const { connection, channel, cancel } = createMockChannel();

    await consume(connection, 'webshop.stock-levels', jest.fn<(m: unknown) => Promise<void>>());

    await cancel();

    expect(channel.ack).not.toHaveBeenCalled();
    expect(channel.nack).not.toHaveBeenCalled();
  });
});
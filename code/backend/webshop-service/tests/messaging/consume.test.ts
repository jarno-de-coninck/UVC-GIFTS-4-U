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
  const connection = { createChannel: jest.fn(async () => channel) } as unknown as ChannelModel;

  return {
    connection,
    channel,
    deliver: async (payload: string) => {
      const msg = { content: Buffer.from(payload) } as ConsumeMessage;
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
    jest.restoreAllMocks();
  });

  it('handles one message at a time, so stock changes are applied in order', async () => {
    const { connection, channel } = createMockChannel();

    await consume(connection, 'webshop.stock-levels', jest.fn<(m: unknown) => Promise<void>>());

    expect(channel.prefetch).toHaveBeenCalledWith(1);
  });

  it('parses the JSON, passes it to the handler and acks only after the handler is done', async () => {
    const { connection, channel, deliver } = createMockChannel();
    const handler = jest.fn<(m: unknown) => Promise<void>>().mockResolvedValue(undefined);

    await consume(connection, 'webshop.stock-levels', handler);
    const msg = await deliver(JSON.stringify({ sku: 'MUG-001' }));

    expect(handler).toHaveBeenCalledWith({ sku: 'MUG-001' });
    expect(channel.ack).toHaveBeenCalledWith(msg);
    expect(channel.nack).not.toHaveBeenCalled();
  });

  it('drops a message that is not JSON, without requeueing', async () => {
    const { connection, channel, deliver } = createMockChannel();
    const handler = jest.fn<(m: unknown) => Promise<void>>();

    await consume(connection, 'webshop.stock-levels', handler);
    const msg = await deliver('{not-json');

    expect(handler).not.toHaveBeenCalled();
    expect(channel.nack).toHaveBeenCalledWith(msg, false, false);
  });

  it('drops a message when the handler fails (e.g. the database is not available), without requeueing', async () => {
    const { connection, channel, deliver } = createMockChannel();
    const handler = jest.fn<(m: unknown) => Promise<void>>().mockRejectedValue(new Error('database is locked'));

    await consume(connection, 'webshop.stock-levels', handler);
    const msg = await deliver(JSON.stringify({ sku: 'MUG-001' }));

    expect(channel.nack).toHaveBeenCalledWith(msg, false, false);
    expect(channel.ack).not.toHaveBeenCalled();
  });

  it('ignores the null RabbitMQ sends when the consumer is cancelled', async () => {
    const { connection, channel, cancel } = createMockChannel();

    await consume(connection, 'webshop.stock-levels', jest.fn<(m: unknown) => Promise<void>>());
    await cancel();

    expect(channel.ack).not.toHaveBeenCalled();
    expect(channel.nack).not.toHaveBeenCalled();
  });
});

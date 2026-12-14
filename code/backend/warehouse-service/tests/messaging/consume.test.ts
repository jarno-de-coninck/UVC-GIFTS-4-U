import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import type { ChannelModel, ConsumeMessage } from 'amqplib';
import { consumeQueue } from '../../src/messaging/consume.js';

function createMockChannel() {
  let onMessage: ((msg: ConsumeMessage | null) => Promise<void> | void) | undefined;
  const channel = {
    consume: jest.fn(async (_queue: string, cb: (msg: ConsumeMessage | null) => Promise<void> | void) => {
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
    deliver: async (payload: string) => {
      const msg = { content: Buffer.from(payload) } as ConsumeMessage;
      await onMessage?.(msg);
      return msg;
    },
  };
}

describe('consumeQueue', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('parses JSON, passes it to the handler and acks the message', async () => {
    const { connection, channel, deliver } = createMockChannel();
    const handler = jest.fn<(m: unknown) => Promise<void>>().mockResolvedValue(undefined);

    await consumeQueue(connection, 'warehouse.orders', handler);
    const msg = await deliver(JSON.stringify({ order_id: '123' }));

    expect(handler).toHaveBeenCalledWith({ order_id: '123' });
    expect(channel.ack).toHaveBeenCalledWith(msg);
    expect(channel.nack).not.toHaveBeenCalled();
  });

  it('nacks without requeue when the message is invalid JSON', async () => {
    const { connection, channel, deliver } = createMockChannel();
    const handler = jest.fn<(m: unknown) => Promise<void>>();

    await consumeQueue(connection, 'warehouse.orders', handler);
    const msg = await deliver('{not-json');

    expect(handler).not.toHaveBeenCalled();
    expect(channel.nack).toHaveBeenCalledWith(msg, false, false);
  });

  it('nacks without requeue when the handler throws', async () => {
    const { connection, channel, deliver } = createMockChannel();
    const handler = jest.fn<(m: unknown) => Promise<void>>().mockRejectedValue(new Error('boom'));

    await consumeQueue(connection, 'warehouse.orders', handler);
    const msg = await deliver(JSON.stringify({ order_id: '123' }));

    expect(channel.nack).toHaveBeenCalledWith(msg, false, false);
    expect(channel.ack).not.toHaveBeenCalled();
  });
});

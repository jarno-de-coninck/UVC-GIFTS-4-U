/**
 * A fake RabbitMQ channel for tests of {@link consume}: the test delivers
 * messages itself and checks how they were acked, without RabbitMQ.
 *
 * @module tests/helpers/fakeChannel
 */
import { jest } from '@jest/globals';
import type { ChannelModel, ConsumeMessage } from 'amqplib';

type OnMessage = (msg: ConsumeMessage | null) => Promise<void>;

/** A message with this body; `redelivered` is true when RabbitMQ delivered it before. */
export const message = (body: string, redelivered = false) => ({ content: Buffer.from(body), fields: { redelivered } }) as ConsumeMessage;

/** A fake connection whose channel records the consume callback, acks and nacks. */
export function fakeChannel() {
  const channel = {
    prefetch: jest.fn(async () => {}),
    consume: jest.fn<(queue: string, onMessage: OnMessage) => Promise<void>>(async () => {}),
    ack: jest.fn<(msg: ConsumeMessage) => void>(),
    nack: jest.fn<(msg: ConsumeMessage, allUpTo?: boolean, requeue?: boolean) => void>(),
  };
  const connection = { createChannel: async () => channel } as unknown as ChannelModel;
  /** Delivers a message to the consume callback, as RabbitMQ does; call after consume() started. */
  const deliver: OnMessage = (msg) => channel.consume.mock.calls[0]![1](msg);
  return { channel, connection, deliver };
}

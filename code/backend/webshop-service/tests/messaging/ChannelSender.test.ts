import { EventEmitter } from 'node:events';
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import type { ChannelModel } from 'amqplib';
import { ChannelSender } from '../../src/messaging/ChannelSender.js';
import { validOrderReceived } from './fixtures.js';

type Confirm = (error: unknown) => void;

/** A confirm channel that answers every message with `error` (null = confirmed). */
class FakeChannel extends EventEmitter {
  error: Error | null = null;
  publish = jest.fn((_exchange: string, _key: string, _content: Buffer, _options: object, confirm: Confirm) => confirm(this.error));
}

const connectionWith = (channel: FakeChannel) =>
  ({ createConfirmChannel: async () => channel }) as unknown as ChannelModel;

const send = (sender: ChannelSender) => sender.send('gifts4u.events', 'order.received', validOrderReceived);

describe('ChannelSender', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('sends the message as persistent JSON', async () => {
    const channel = new FakeChannel();
    const sender = new ChannelSender();
    await sender.open(connectionWith(channel));

    await send(sender);

    const [exchange, routingKey, content, options] = channel.publish.mock.calls[0];
    expect([exchange, routingKey]).toEqual(['gifts4u.events', 'order.received']);
    expect(JSON.parse(content.toString())).toEqual(validOrderReceived);
    expect(options).toEqual({ persistent: true, contentType: 'application/json', messageId: validOrderReceived.event_id });
  });

  it('fails while RabbitMQ is not connected', async () => {
    await expect(send(new ChannelSender())).rejects.toThrow('No open RabbitMQ channel');
  });

  it('fails when RabbitMQ does not confirm the message', async () => {
    const channel = new FakeChannel();
    channel.error = new Error('channel closed');
    const sender = new ChannelSender();
    await sender.open(connectionWith(channel));

    await expect(send(sender)).rejects.toThrow('channel closed');
  });

  it('survives a channel error, and works again after a reconnect', async () => {
    const first = new FakeChannel();
    const sender = new ChannelSender();
    await sender.open(connectionWith(first));

    first.emit('error', new Error('broken'));
    first.emit('close');
    await expect(send(sender)).rejects.toThrow('No open RabbitMQ channel');

    await sender.open(connectionWith(new FakeChannel()));
    await expect(send(sender)).resolves.toBeUndefined();
  });
});

/**
 * Unit tests for {@link ChannelSender}.
 *
 * A fake channel records what would be published to RabbitMQ.
 *
 * @module tests/messaging/ChannelSender
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { EventEmitter } from 'node:events';
import type { ChannelModel } from 'amqplib';
import { ChannelSender } from '../../src/messaging/ChannelSender.js';
import { RestockConfirmedEvent } from '../../src/messaging/schemas.js';
import { restockConfirmed } from './fixtures.js';

type FakeChannel = EventEmitter & { publish: jest.Mock<(exchange: string, routingKey: string, content: Buffer, options: object) => boolean> };

let channel: FakeChannel;
let sender: ChannelSender;

const connection = () => ({ createChannel: async () => channel }) as unknown as ChannelModel;
const event = () => RestockConfirmedEvent.parse(restockConfirmed());

beforeEach(() => {
  channel = Object.assign(new EventEmitter(), { publish: jest.fn(() => true) }) as FakeChannel;
  sender = new ChannelSender();
});

describe('ChannelSender', () => {
  it('publishes the event as persistent JSON with its event_id as message id', async () => {
    await sender.open(connection());

    sender.send('gifts4u.events', 'restock.confirmed', event());

    const [exchange, routingKey, content, options] = channel.publish.mock.calls[0]!;
    expect(exchange).toBe('gifts4u.events');
    expect(routingKey).toBe('restock.confirmed');
    expect(JSON.parse(content.toString())).toEqual(restockConfirmed());
    expect(options).toEqual({ persistent: true, contentType: 'application/json', messageId: restockConfirmed().event_id });
  });

  it('throws before a channel is opened', () => {
    expect(() => sender.send('gifts4u.events', 'restock.confirmed', event())).toThrow('No open RabbitMQ channel');
  });

  it('throws after the channel is closed, e.g. when RabbitMQ goes down', async () => {
    await sender.open(connection());

    channel.emit('close');

    expect(() => sender.send('gifts4u.events', 'restock.confirmed', event())).toThrow('No open RabbitMQ channel');
    expect(channel.publish).not.toHaveBeenCalled();
  });
});

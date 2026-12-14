/**
 * Unit tests for {@link ChannelSender}.
 *
 * A fake confirm channel records what would be published to RabbitMQ and
 * lets each test decide whether the broker confirms it.
 *
 * @module tests/messaging/ChannelSender
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { EventEmitter } from 'node:events';
import type { ChannelModel } from 'amqplib';
import { ChannelSender } from '../../src/messaging/ChannelSender.js';
import { ShipmentRegisteredEvent } from '../../src/messaging/schemas.js';
import { shipmentRegistered } from './fixtures.js';

type Confirm = (error: unknown) => void;
type FakeChannel = EventEmitter & {
  publish: jest.Mock<(exchange: string, routingKey: string, content: Buffer, options: object, confirm: Confirm) => boolean>;
};

let channel: FakeChannel;
let sender: ChannelSender;

const connection = () => ({ createConfirmChannel: async () => channel }) as unknown as ChannelModel;
const event = () => ShipmentRegisteredEvent.parse(shipmentRegistered());

/** Makes the fake broker answer every publish with `error` (`null` = confirmed). */
const brokerAnswers = (error: Error | null) => {
  channel.publish.mockImplementation((_exchange, _routingKey, _content, _options, confirm) => {
    confirm(error);
    return true;
  });
};

beforeEach(() => {
  channel = Object.assign(new EventEmitter(), { publish: jest.fn() }) as FakeChannel;
  sender = new ChannelSender();
});

describe('ChannelSender', () => {
  it('publishes the event as persistent JSON with its event_id as message id', async () => {
    brokerAnswers(null);
    await sender.open(connection());

    await sender.send('gifts4u.events', 'shipment.registered', event());

    const [exchange, routingKey, content, options] = channel.publish.mock.calls[0]!;
    expect(exchange).toBe('gifts4u.events');
    expect(routingKey).toBe('shipment.registered');
    expect(JSON.parse(content.toString())).toEqual(shipmentRegistered());
    expect(options).toEqual({ persistent: true, contentType: 'application/json', messageId: shipmentRegistered().event_id });
  });

  it('resolves only after RabbitMQ confirms the message', async () => {
    let confirm: Confirm = () => {};
    channel.publish.mockImplementation((_exchange, _routingKey, _content, _options, callback) => {
      confirm = callback;
      return true;
    });
    await sender.open(connection());

    let resolved = false;
    const sending = sender.send('gifts4u.events', 'shipment.registered', event()).then(() => {
      resolved = true;
    });
    await Promise.resolve();
    expect(resolved).toBe(false);

    confirm(null);
    await sending;
    expect(resolved).toBe(true);
  });

  it('rejects when the channel closes before RabbitMQ confirms the message', async () => {
    brokerAnswers(new Error('channel closed'));
    await sender.open(connection());

    await expect(sender.send('gifts4u.events', 'shipment.registered', event())).rejects.toThrow('channel closed');
  });

  it('rejects when RabbitMQ nacks the message', async () => {
    brokerAnswers(new Error('message nacked'));
    await sender.open(connection());

    await expect(sender.send('gifts4u.events', 'shipment.registered', event())).rejects.toThrow('message nacked');
  });

  it('rejects before a channel is opened', async () => {
    await expect(sender.send('gifts4u.events', 'shipment.registered', event())).rejects.toThrow('No open RabbitMQ channel');
  });

  it('rejects after the channel is closed, e.g. when RabbitMQ goes down', async () => {
    await sender.open(connection());

    channel.emit('close');

    await expect(sender.send('gifts4u.events', 'shipment.registered', event())).rejects.toThrow('No open RabbitMQ channel');
    expect(channel.publish).not.toHaveBeenCalled();
  });
});

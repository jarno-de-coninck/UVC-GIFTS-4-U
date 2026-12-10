/**
 * Unit tests for {@link declareTopology} (US-DHL-17 AC1).
 *
 * A mocked channel records the declare calls, so no RabbitMQ is needed.
 *
 * @module tests/messaging/topology
 */
import { describe, it, expect, jest } from '@jest/globals';
import type { Channel, ChannelModel } from 'amqplib';
import { BINDINGS, EXCHANGE, declareTopology } from '../../src/messaging/topology.js';

/** A channel whose declare calls succeed and are recorded. */
const mockChannel = () => ({
  assertExchange: jest.fn(async () => ({})),
  assertQueue: jest.fn(async () => ({})),
  bindQueue: jest.fn(async () => ({})),
  close: jest.fn(async () => {}),
});

/** Declares the topology on a fake connection and returns the channel it used. */
const declareOnMockChannel = async () => {
  const channel = mockChannel();
  const connection = { createChannel: jest.fn(async () => channel as unknown as Channel) };
  await declareTopology(connection as unknown as ChannelModel);
  return channel;
};

describe('declareTopology', () => {
  it('declares the shared gifts4u.events topic exchange as durable', async () => {
    const channel = await declareOnMockChannel();

    expect(channel.assertExchange).toHaveBeenCalledWith('gifts4u.events', 'topic', { durable: true });
  });

  it('declares the transport requests queue as durable and binds it to transport.requested', async () => {
    const channel = await declareOnMockChannel();

    expect(channel.assertQueue).toHaveBeenCalledWith('dhl.transport-requests', { durable: true });
    expect(channel.bindQueue).toHaveBeenCalledWith('dhl.transport-requests', 'gifts4u.events', 'transport.requested');
  });

  it('declares the re-delivery requests queue as durable and binds it to shipment.redelivery.requested', async () => {
    const channel = await declareOnMockChannel();

    expect(channel.assertQueue).toHaveBeenCalledWith('dhl.redelivery-requests', { durable: true });
    expect(channel.bindQueue).toHaveBeenCalledWith(
      'dhl.redelivery-requests',
      'gifts4u.events',
      'shipment.redelivery.requested',
    );
  });

  it('declares and binds every queue in BINDINGS, and nothing else', async () => {
    const channel = await declareOnMockChannel();

    for (const { queue, routingKey } of BINDINGS) {
      expect(channel.assertQueue).toHaveBeenCalledWith(queue, { durable: true });
      expect(channel.bindQueue).toHaveBeenCalledWith(queue, EXCHANGE, routingKey);
    }
    expect(channel.assertQueue).toHaveBeenCalledTimes(BINDINGS.length);
    expect(channel.bindQueue).toHaveBeenCalledTimes(BINDINGS.length);
  });

  it('declares the exchange before binding queues to it', async () => {
    const channel = await declareOnMockChannel();

    const exchangeOrder = channel.assertExchange.mock.invocationCallOrder[0] ?? Infinity;
    const bindOrder = channel.bindQueue.mock.invocationCallOrder[0] ?? -1;
    expect(exchangeOrder).toBeLessThan(bindOrder);
  });

  it('closes the channel when done', async () => {
    const channel = await declareOnMockChannel();

    expect(channel.close).toHaveBeenCalledTimes(1);
  });
});

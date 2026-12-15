import { describe, it, expect, jest } from '@jest/globals';
import type { ChannelModel } from 'amqplib';
import { BINDINGS, EXCHANGE, STOCK_LEVELS_QUEUE, declareTopology } from '../../src/messaging/topology.js';

function createMockConnection() {
  const channel = {
    assertExchange: jest.fn(async () => ({})),
    assertQueue: jest.fn(async () => ({})),
    bindQueue: jest.fn(async () => ({})),
    close: jest.fn(async () => {}),
  };
  const connection = { createChannel: jest.fn(async () => channel) } as unknown as ChannelModel;

  return { connection, channel };
}

describe('declareTopology', () => {
  it('declares the shared topic exchange gifts4u.events as durable', async () => {
    const { connection, channel } = createMockConnection();

    await declareTopology(connection);

    expect(EXCHANGE).toBe('gifts4u.events');
    expect(channel.assertExchange).toHaveBeenCalledWith('gifts4u.events', 'topic', { durable: true });
  });

  it('declares a durable queue for stock changes, so none are lost while the webshop is down', async () => {
    const { connection, channel } = createMockConnection();

    await declareTopology(connection);

    expect(STOCK_LEVELS_QUEUE).toBe('webshop.stock-levels');
    expect(channel.assertQueue).toHaveBeenCalledWith('webshop.stock-levels', { durable: true });
  });

  it('binds the queue to stock.level_changed only', async () => {
    const { connection, channel } = createMockConnection();

    await declareTopology(connection);

    expect(BINDINGS).toHaveLength(1);
    expect(channel.bindQueue).toHaveBeenCalledTimes(1);
    expect(channel.bindQueue).toHaveBeenCalledWith('webshop.stock-levels', 'gifts4u.events', 'stock.level_changed');
  });

  it('closes the channel it used', async () => {
    const { connection, channel } = createMockConnection();

    await declareTopology(connection);

    expect(channel.close).toHaveBeenCalled();
  });
});

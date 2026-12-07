import { describe, it, expect, jest } from '@jest/globals';
import type { ChannelModel } from 'amqplib';
import {
  BINDINGS,
  EXCHANGE,
  RoutingKey,
  WAREHOUSE_ORDERS_QUEUE,
  declareTopology,
} from '../../src/messaging/topology.js';

function createMockConnection() {
  const calls: string[] = [];
  const channel = {
    assertExchange: jest.fn(async (name: string, type: string, opts: unknown) => {
      calls.push(`exchange:${name}`);
      return { exchange: name, type, opts };
    }),
    assertQueue: jest.fn(async (name: string) => {
      calls.push(`queue:${name}`);
      return { queue: name };
    }),
    bindQueue: jest.fn(async (queue: string, exchange: string, key: string) => {
      calls.push(`bind:${queue}:${key}`);
      return { queue, exchange, key };
    }),
    close: jest.fn(async () => {
      calls.push('close');
    }),
  };

  const connection = {
    createChannel: jest.fn(async () => channel),
  } as unknown as ChannelModel;

  return { connection, channel, calls };
}

describe('declareTopology', () => {
  it('declares the shared gifts4u.events durable topic exchange before queues', async () => {
    const { connection, channel, calls } = createMockConnection();

    await declareTopology(connection);

    expect(channel.assertExchange).toHaveBeenCalledWith(EXCHANGE, 'topic', { durable: true });
    expect(calls[0]).toBe(`exchange:${EXCHANGE}`);
    expect(calls[calls.length - 1]).toBe('close');
  });

  it('declares every warehouse queue as durable and binds all routing keys', async () => {
    const { connection, channel } = createMockConnection();

    await declareTopology(connection);

    for (const { queue, routingKeys } of BINDINGS) {
      expect(channel.assertQueue).toHaveBeenCalledWith(queue, { durable: true });
      for (const key of routingKeys) {
        expect(channel.bindQueue).toHaveBeenCalledWith(queue, EXCHANGE, key);
      }
    }

    expect(channel.bindQueue).toHaveBeenCalledWith(
      WAREHOUSE_ORDERS_QUEUE,
      EXCHANGE,
      RoutingKey.ORDER_RECEIVED,
    );
    expect(channel.close).toHaveBeenCalledTimes(1);
  });
});

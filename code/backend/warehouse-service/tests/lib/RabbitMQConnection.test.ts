import { EventEmitter } from 'node:events';
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import type { ChannelModel } from 'amqplib';
import { RabbitMQConnection, type ConnectFn } from '../../src/lib/RabbitMQConnection.js';

class FakeBrokerConnection extends EventEmitter {
  close = jest.fn<() => Promise<void>>().mockResolvedValue(undefined);
}

describe('RabbitMQConnection', () => {
  const fastRetry = { initialDelayMs: 1, maxDelayMs: 4 };

  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('retries until RabbitMQ becomes reachable and runs onConnect', async () => {
    const fakeConn = new FakeBrokerConnection();
    const connectFn = jest
      .fn<ConnectFn>()
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockResolvedValueOnce(fakeConn as unknown as ChannelModel);
    const onConnect = jest.fn<(c: ChannelModel) => Promise<void>>().mockResolvedValue(undefined);

    const client = new RabbitMQConnection('amqp://localhost', {
      connectFn,
      retry: fastRetry,
      onConnect,
    });

    await client.connect();

    expect(client.isConnected).toBe(true);
    expect(connectFn).toHaveBeenCalledTimes(2);
    expect(onConnect).toHaveBeenCalledWith(fakeConn);
  });

  it('closes connection and retries when onConnect fails', async () => {
    const firstConn = new FakeBrokerConnection();
    const secondConn = new FakeBrokerConnection();
    const connectFn = jest
      .fn<ConnectFn>()
      .mockResolvedValueOnce(firstConn as unknown as ChannelModel)
      .mockResolvedValueOnce(secondConn as unknown as ChannelModel);
    const onConnect = jest
      .fn<(c: ChannelModel) => Promise<void>>()
      .mockRejectedValueOnce(new Error('topology error'))
      .mockResolvedValueOnce(undefined);

    const client = new RabbitMQConnection('amqp://localhost', {
      connectFn,
      retry: fastRetry,
      onConnect,
    });

    await client.connect();

    expect(firstConn.close).toHaveBeenCalledTimes(1);
    expect(client.isConnected).toBe(true);
    expect(connectFn).toHaveBeenCalledTimes(2);
  });

  it('reconnects and re-runs onConnect when the connection closes', async () => {
    const firstConn = new FakeBrokerConnection();
    const secondConn = new FakeBrokerConnection();
    const connectFn = jest
      .fn<ConnectFn>()
      .mockResolvedValueOnce(firstConn as unknown as ChannelModel)
      .mockResolvedValueOnce(secondConn as unknown as ChannelModel);
    const onConnect = jest.fn<(c: ChannelModel) => Promise<void>>().mockResolvedValue(undefined);

    const client = new RabbitMQConnection('amqp://localhost', {
      connectFn,
      retry: fastRetry,
      onConnect,
    });

    await client.connect();
    firstConn.emit('close');

    // Wait a tick for the background reconnect loop to finish
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(connectFn).toHaveBeenCalledTimes(2);
    expect(onConnect).toHaveBeenCalledTimes(2);
    expect(client.isConnected).toBe(true);
  });
});

/**
 * Unit tests for {@link RabbitMQConnection}.
 *
 * A fake connect function stands in for amqplib, so no RabbitMQ is needed.
 * Fake timers let the tests skip the waits between retries.
 *
 * @module tests/lib/RabbitMQConnection
 */
import { EventEmitter } from 'node:events';
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import type { ChannelModel } from 'amqplib';
import { RabbitMQConnection, type ConnectFn, type OnConnect } from '../../src/lib/RabbitMQConnection.js';

const URL = 'amqp://test';
const RETRY = { initialDelayMs: 1000, maxDelayMs: 4000 };

/** A stand-in for an amqplib connection: only the events and close() are used. */
const fakeConnection = () =>
  Object.assign(new EventEmitter(), { close: jest.fn(async () => {}) }) as unknown as ChannelModel;

/** Connect function that fails `failures` times and then returns `connection`. */
const failingConnect = (failures: number, connection = fakeConnection()) => {
  let attempts = 0;
  return jest.fn<ConnectFn>(async () => {
    attempts++;
    if (attempts <= failures) throw new Error('ECONNREFUSED');
    return connection;
  });
};

beforeEach(() => {
  jest.useFakeTimers();
  // The retries log on purpose; keep the test output clean
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('RabbitMQConnection', () => {
  it('is not connected before connect() is called', () => {
    const connection = new RabbitMQConnection(URL, { connectFn: failingConnect(0), retry: RETRY });

    expect(connection.isConnected).toBe(false);
  });

  it('connects on the first attempt when the broker is up', async () => {
    const connect = failingConnect(0);
    const connection = new RabbitMQConnection(URL, { connectFn: connect, retry: RETRY });

    await connection.connect();

    expect(connect).toHaveBeenCalledWith(URL);
    expect(connection.isConnected).toBe(true);
  });

  it('retries with a doubling delay instead of throwing', async () => {
    const connect = failingConnect(2);
    const connection = new RabbitMQConnection(URL, { connectFn: connect, retry: RETRY });

    void connection.connect();
    await jest.advanceTimersByTimeAsync(0);
    expect(connect).toHaveBeenCalledTimes(1);
    expect(connection.isConnected).toBe(false);

    await jest.advanceTimersByTimeAsync(1000);
    expect(connect).toHaveBeenCalledTimes(2);

    // Second wait is 2000ms, so nothing happens 1ms before it ends
    await jest.advanceTimersByTimeAsync(1999);
    expect(connect).toHaveBeenCalledTimes(2);

    await jest.advanceTimersByTimeAsync(1);
    expect(connect).toHaveBeenCalledTimes(3);
    expect(connection.isConnected).toBe(true);
  });

  it('never waits longer than the maximum delay', async () => {
    const connect = failingConnect(4);
    const connection = new RabbitMQConnection(URL, { connectFn: connect, retry: RETRY });

    void connection.connect();
    // Waits: 1000 + 2000 + 4000 + 4000 (capped, not 8000)
    await jest.advanceTimersByTimeAsync(1000 + 2000 + 4000 + 4000);

    expect(connect).toHaveBeenCalledTimes(5);
    expect(connection.isConnected).toBe(true);
  });

  it('reconnects when an open connection is lost', async () => {
    const amqpConnection = fakeConnection();
    const connect = failingConnect(0, amqpConnection);
    const connection = new RabbitMQConnection(URL, { connectFn: connect, retry: RETRY });
    await connection.connect();

    amqpConnection.emit('close');
    expect(connection.isConnected).toBe(false);

    await jest.advanceTimersByTimeAsync(0);
    expect(connect).toHaveBeenCalledTimes(2);
    expect(connection.isConnected).toBe(true);
  });

  it('does not crash on a connection error event', async () => {
    const amqpConnection = fakeConnection();
    const connection = new RabbitMQConnection(URL, { connectFn: failingConnect(0, amqpConnection), retry: RETRY });
    await connection.connect();

    // An EventEmitter throws on 'error' when nobody listens, so this proves there is a listener
    expect(() => amqpConnection.emit('error', new Error('heartbeat timeout'))).not.toThrow();
  });
});

describe('RabbitMQConnection onConnect', () => {
  it('runs onConnect with the new connection before reporting connected', async () => {
    const amqpConnection = fakeConnection();
    let connectedDuringSetup: boolean | undefined;
    const connection: RabbitMQConnection = new RabbitMQConnection(URL, {
      connectFn: failingConnect(0, amqpConnection),
      retry: RETRY,
      onConnect: async () => {
        connectedDuringSetup = connection.isConnected;
      },
    });

    await connection.connect();

    expect(connectedDuringSetup).toBe(false);
    expect(connection.isConnected).toBe(true);
  });

  it('runs onConnect again after a reconnect', async () => {
    const amqpConnection = fakeConnection();
    const onConnect = jest.fn<OnConnect>(async () => {});
    const connection = new RabbitMQConnection(URL, { connectFn: failingConnect(0, amqpConnection), retry: RETRY, onConnect });
    await connection.connect();

    amqpConnection.emit('close');
    await jest.advanceTimersByTimeAsync(0);

    expect(onConnect).toHaveBeenCalledTimes(2);
    expect(onConnect).toHaveBeenCalledWith(amqpConnection);
  });

  it('closes the connection and retries when onConnect fails', async () => {
    const amqpConnection = fakeConnection();
    const connect = failingConnect(0, amqpConnection);
    let setups = 0;
    const onConnect = jest.fn<OnConnect>(async () => {
      setups++;
      if (setups === 1) throw new Error('PRECONDITION_FAILED');
    });
    const connection = new RabbitMQConnection(URL, { connectFn: connect, retry: RETRY, onConnect });

    void connection.connect();
    await jest.advanceTimersByTimeAsync(0);
    expect(amqpConnection.close).toHaveBeenCalledTimes(1);
    expect(connection.isConnected).toBe(false);

    await jest.advanceTimersByTimeAsync(1000);
    expect(connect).toHaveBeenCalledTimes(2);
    expect(connection.isConnected).toBe(true);
  });
});

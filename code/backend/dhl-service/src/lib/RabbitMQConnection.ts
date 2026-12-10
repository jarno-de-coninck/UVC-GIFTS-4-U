/**
 * A RabbitMQ connection that keeps retrying instead of crashing.
 *
 * @module lib/RabbitMQConnection
 */
import amqp, { type ChannelModel } from 'amqplib';

/** Opens a connection to the broker. Injected so tests can pass in a fake one. */
export type ConnectFn = (url: string) => Promise<ChannelModel>;

/** How long to wait between connection attempts. */
export interface RetryOptions {
  /** Wait before the second attempt, in milliseconds. Doubles after every failed attempt. */
  initialDelayMs: number;
  /** The wait never grows beyond this, in milliseconds. */
  maxDelayMs: number;
}

/** Runs after every successful (re)connect, e.g. to declare exchanges and queues. */
export type OnConnect = (connection: ChannelModel) => Promise<void>;

/** Optional settings; the defaults are meant for production. */
export interface ConnectionOptions {
  /** Opens the connection. Defaults to amqplib. */
  connectFn?: ConnectFn;
  /** Backoff settings between attempts. */
  retry?: RetryOptions;
  /** Setup to run on every new connection. If it fails, the attempt counts as failed. */
  onConnect?: OnConnect;
}

const DEFAULT_RETRY: RetryOptions = { initialDelayMs: 1000, maxDelayMs: 30000 };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Short reason for a failed connection attempt.
 *
 * Connecting to `localhost` tries IPv4 and IPv6, and when both are refused Node
 * throws an AggregateError with an empty message, so prefer the error code.
 */
const describeError = (error: unknown): string => {
  const { code, message } = error as { code?: string; message?: string };
  return code || message || String(error);
};

/**
 * Connects to RabbitMQ and reconnects whenever the connection is lost.
 *
 * The service must start even when the broker is not ready yet (e.g. while
 * its container is still booting), so a failed attempt is retried with
 * exponential backoff (1s, 2s, 4s, ... up to 30s) instead of throwing.
 *
 * @example
 * const connection = new RabbitMQConnection('amqp://localhost');
 * void connection.connect(); // resolves once connected
 * connection.isConnected;    // false until then
 */
export class RabbitMQConnection {
  private connection: ChannelModel | null = null;
  private readonly connectFn: ConnectFn;
  private readonly retry: RetryOptions;
  private readonly onConnect?: OnConnect;

  /**
   * @param url - AMQP URL of the broker, e.g. `amqp://guest:guest@localhost:5672`.
   * @param options - Optional connect function, backoff and setup, see {@link ConnectionOptions}.
   */
  constructor(
    private readonly url: string,
    options: ConnectionOptions = {},
  ) {
    this.connectFn = options.connectFn ?? amqp.connect;
    this.retry = options.retry ?? DEFAULT_RETRY;
    this.onConnect = options.onConnect;
  }

  /** Whether there is an open connection to the broker right now. */
  get isConnected(): boolean {
    return this.connection !== null;
  }

  /**
   * Connects to the broker, retrying until it succeeds.
   *
   * Never rejects, so it is safe to call without awaiting it.
   */
  async connect(): Promise<void> {
    let delay = this.retry.initialDelayMs;

    while (!this.connection) {
      try {
        const connection = await this.connectFn(this.url);
        // amqplib emits 'error' before 'close'; without a listener the error would crash the process
        connection.on('error', (error: Error) => console.error('RabbitMQ connection error:', error.message));
        await this.setUp(connection);
        // Registered after setup, so closing a connection whose setup failed doesn't start a second reconnect loop
        connection.on('close', () => this.handleClose());
        this.connection = connection;
        console.log('Connected to RabbitMQ');
      } catch (error) {
        console.error(`RabbitMQ not reachable (${describeError(error)}), retrying in ${delay / 1000}s`);
        await wait(delay);
        delay = Math.min(delay * 2, this.retry.maxDelayMs);
      }
    }
  }

  /**
   * Runs `onConnect` on a new connection. On failure the connection is closed
   * and the error rethrown, so `connect()` treats it as a failed attempt.
   */
  private async setUp(connection: ChannelModel): Promise<void> {
    try {
      await this.onConnect?.(connection);
    } catch (error) {
      await connection.close().catch(() => {});
      throw error;
    }
  }

  /** Called when an open connection drops: forget it and start reconnecting. */
  private handleClose(): void {
    this.connection = null;
    console.error('RabbitMQ connection lost, reconnecting');
    void this.connect();
  }
}

import amqp, { type ChannelModel } from 'amqplib';

export type ConnectFn = (url: string) => Promise<ChannelModel>;

export interface RetryOptions {
  initialDelayMs: number;
  maxDelayMs: number;
}

export type OnConnect = (connection: ChannelModel) => Promise<void>;

export interface ConnectionOptions {
  connectFn?: ConnectFn;
  retry?: RetryOptions;
  onConnect?: OnConnect;
}

const DEFAULT_RETRY: RetryOptions = { initialDelayMs: 1000, maxDelayMs: 30000 };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const describeError = (error: unknown): string => {
  const { code, message } = error as { code?: string; message?: string };
  return code || message || String(error);
};

/**
 * Connects to RabbitMQ with exponential backoff and reconnects when the
 * connection drops, running `onConnect` on every new connection.
 */
export class RabbitMQConnection {
  private connection: ChannelModel | null = null;
  private readonly connectFn: ConnectFn;
  private readonly retry: RetryOptions;
  private readonly onConnect?: OnConnect;

  constructor(
    private readonly url: string,
    options: ConnectionOptions = {},
  ) {
    this.connectFn = options.connectFn ?? amqp.connect;
    this.retry = options.retry ?? DEFAULT_RETRY;
    this.onConnect = options.onConnect;
  }

  get isConnected(): boolean {
    return this.connection !== null;
  }

  async connect(): Promise<void> {
    let delay = this.retry.initialDelayMs;

    while (!this.connection) {
      try {
        const connection = await this.connectFn(this.url);
        connection.on('error', (error: Error) => console.error('RabbitMQ connection error:', error.message));
        await this.runSetup(connection);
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

  private async runSetup(connection: ChannelModel): Promise<void> {
    try {
      await this.onConnect?.(connection);
    } catch (error) {
      await connection.close().catch(() => {});
      throw error;
    }
  }

  private handleClose(): void {
    this.connection = null;
    console.error('RabbitMQ connection lost, reconnecting');
    void this.connect();
  }
}

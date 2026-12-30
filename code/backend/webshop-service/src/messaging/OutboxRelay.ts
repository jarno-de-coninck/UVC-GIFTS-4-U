/**
 * Publishes the messages waiting in the outbox (products/api-message-design.md, Reliability).
 *
 * @module messaging/OutboxRelay
 */
import type { OutboxEvent, PrismaClient } from '../generated/prisma/client.js';
import type { EventPublisher } from './EventPublisher.js';

/** How often the relay looks for unsent messages, in milliseconds. */
export const DEFAULT_INTERVAL_MS = 500;

/** The most messages one round publishes; the rest wait for the next round. */
export const DEFAULT_BATCH_SIZE = 100;

/** Puts the saved `data` in the envelope of the API Message Design. */
function toEnvelope(row: OutboxEvent) {
  return {
    event_id: row.eventId,
    event_type: row.eventType,
    event_version: 1,
    occurred_at: row.createdAt.toISOString(),
    producer: 'WEBSHOP',
    correlation_id: row.correlationId,
    data: row.payload,
  };
}

/**
 * Background job that sends every outbox message without `published_at` to RabbitMQ, oldest first, and marks it
 * as sent only after RabbitMQ has confirmed it.
 *
 * While RabbitMQ is down the round stops and the messages stay in the outbox for a later round, so their order
 * stays the same. When the webshop stops between sending and marking, the message is sent again with the same
 * `event_id`, which the receivers use to skip duplicates.
 *
 * A message that breaks the contract can only be a bug in the webshop. It is logged once and stays in the outbox.
 */
export class OutboxRelay {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private brokerDown = false;
  /** `event_id`s that break the contract, so they are not checked and logged again every round. */
  private readonly rejected = new Set<string>();

  /**
   * @param db - Prisma client of the webshop database.
   * @param publisher - Validates and sends the messages.
   * @param intervalMs - Time between rounds.
   * @param batchSize - The most messages one round publishes.
   */
  constructor(
    private readonly db: PrismaClient,
    private readonly publisher: EventPublisher,
    private readonly intervalMs = DEFAULT_INTERVAL_MS,
    private readonly batchSize = DEFAULT_BATCH_SIZE,
  ) {}

  /** Runs a round every `intervalMs` until {@link stop} is called. */
  start(): void {
    this.timer ??= setInterval(() => void this.tick(), this.intervalMs);
  }

  /** Stops starting new rounds; a round that is running finishes. */
  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /**
   * One round: publishes up to `batchSize` unsent messages, oldest first.
   *
   * @returns The number of messages that were published.
   */
  async runOnce(): Promise<number> {
    const rows = await this.db.outboxEvent.findMany({
      where: { publishedAt: null, eventId: { notIn: [...this.rejected] } },
      orderBy: { createdAt: 'asc' },
      take: this.batchSize,
    });
    let published = 0;

    for (const row of rows) {
      try {
        if (!(await this.publisher.publish(toEnvelope(row)))) {
          this.rejected.add(row.eventId);
          continue;
        }
      } catch (error) {
        // Log only the first failed round, not one line every round while RabbitMQ is down
        if (!this.brokerDown) {
          console.error(
            `Could not publish outbox messages (${error instanceof Error ? error.message : String(error)}), retrying every round`,
          );
        }
        this.brokerDown = true;
        return published;
      }

      await this.db.outboxEvent.update({ where: { eventId: row.eventId }, data: { publishedAt: new Date() } });
      console.log(`Published ${row.eventType} (event_id ${row.eventId}, correlation_id ${row.correlationId})`);
      this.brokerDown = false;
      published++;
    }

    return published;
  }

  /** Runs a round, unless the previous one is still busy, so no message is sent twice. */
  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;

    try {
      await this.runOnce();
    } catch (error) {
      console.error('Outbox relay round failed:', error instanceof Error ? error.message : error);
    } finally {
      this.running = false;
    }
  }
}

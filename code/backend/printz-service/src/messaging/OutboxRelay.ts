/**
 * Publishes the events waiting in the outbox (outbox pattern, API Message Design).
 *
 * @module messaging/OutboxRelay
 */
import type { PrismaClient } from '../generated/prisma/client.js';
import type { EventPublisher } from './EventPublisher.js';

/**
 * How often the relay looks for unpublished events, in milliseconds.
 *
 * A round is skipped while the previous one is still busy, so an event can
 * wait almost two intervals; 500 ms keeps that around a second, so the
 * Control Tower sees a print status change almost right away.
 */
export const DEFAULT_INTERVAL_MS = 500;

/** The most events one round publishes; the rest wait for the next round. */
export const DEFAULT_BATCH_SIZE = 100;

/**
 * Background job that sends every outbox event without `published_at` to
 * RabbitMQ, oldest first, and marks it as published only after RabbitMQ has
 * confirmed it (US-PZ-13 AC2 + AC3).
 *
 * When the broker is not available, the round stops and the remaining events
 * stay in the outbox until a later round, so they are still sent in order. An
 * event that breaks the contract is logged by the publisher and stays in the
 * outbox too: that can only be a bug in PRINTZ, and leaving it there keeps it
 * visible.
 *
 * @example
 * const relay = new OutboxRelay(prisma, publisher);
 * relay.start(); // publishes about every half second
 */
export class OutboxRelay {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private brokerDown = false;

  /**
   * @param db - Prisma client of the PRINTZ database.
   * @param publisher - Validates and sends the events.
   * @param intervalMs - Time between rounds.
   * @param batchSize - The most events one round publishes; the rest wait for the next round.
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
   * One round: publishes up to `batchSize` unpublished events, oldest first.
   *
   * @returns The number of events that were published.
   */
  async runOnce(): Promise<number> {
    const events = await this.db.outboxEvent.findMany({
      where: { publishedAt: null },
      orderBy: { createdAt: 'asc' },
      take: this.batchSize,
    });
    let published = 0;

    for (const event of events) {
      try {
        if (!(await this.publisher.publish(JSON.parse(event.payload)))) continue;
      } catch (error) {
        // Log only the first failed round, not one line every round while the broker is down
        if (!this.brokerDown) {
          console.error(`Could not publish outbox events (${error instanceof Error ? error.message : String(error)}), retrying every round`);
        }
        this.brokerDown = true;
        return published;
      }

      await this.db.outboxEvent.update({ where: { eventId: event.eventId }, data: { publishedAt: new Date() } });
      published++;
    }

    this.brokerDown = false;
    return published;
  }

  /** Runs a round, unless the previous one is still busy, so no event is sent twice. */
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

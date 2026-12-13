import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import type { EventPublisher } from './EventPublisher.js';
import type { WarehouseEvent } from './schemas.js';

export const DEFAULT_OUTBOX_INTERVAL_MS = 1000;
export const DEFAULT_OUTBOX_BATCH_SIZE = 100;

type OutboxWriter = Pick<PrismaClient | Prisma.TransactionClient, 'outboxEvent'>;

export async function enqueueOutboxEvent(
  db: OutboxWriter,
  event: WarehouseEvent,
): Promise<void> {
  await db.outboxEvent.create({
    data: {
      eventId: event.event_id,
      eventType: event.event_type,
      correlationId: event.correlation_id,
      payload: JSON.stringify(event),
    },
  });
}

export class OutboxRelay {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private brokerDown = false;

  constructor(
    private readonly db: PrismaClient,
    private readonly publisher: EventPublisher,
    private readonly intervalMs = DEFAULT_OUTBOX_INTERVAL_MS,
    private readonly batchSize = DEFAULT_OUTBOX_BATCH_SIZE,
  ) {}

  start(): void {
    this.timer ??= setInterval(() => void this.tick(), this.intervalMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async runOnce(): Promise<number> {
    const pending = await this.db.outboxEvent.findMany({
      where: { publishedAt: null },
      orderBy: [{ createdAt: 'asc' }, { eventId: 'asc' }],
      take: this.batchSize,
    });

    let published = 0;

    for (const row of pending) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(row.payload);
      } catch (err) {
        console.error(`Invalid JSON in outbox event ${row.eventId}:`, err);
        continue;
      }

      try {
        const sent = await this.publisher.publish(parsed);
        if (!sent) continue;
      } catch (err) {
        if (!this.brokerDown) {
          console.error(
            `Outbox publish paused (${err instanceof Error ? err.message : String(err)}), will retry`,
          );
        }
        this.brokerDown = true;
        return published;
      }

      await this.db.outboxEvent.update({
        where: { eventId: row.eventId },
        data: { publishedAt: new Date() },
      });
      published++;
    }

    this.brokerDown = false;
    return published;
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;

    try {
      await this.runOnce();
    } catch (err) {
      console.error('Outbox relay tick failed:', err instanceof Error ? err.message : err);
    } finally {
      this.running = false;
    }
  }
}

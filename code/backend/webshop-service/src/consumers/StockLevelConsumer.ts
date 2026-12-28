/**
 * Keeps the webshop's copy of the stock up to date from the warehouse's events.
 *
 * @module consumers/StockLevelConsumer
 */
import { z } from 'zod';
import type { PrismaClient } from '../generated/prisma/client.js';
import { StockLevelChangedEvent } from '../messaging/schemas.js';

/** How far the webshop's stock may be behind the warehouse (WS-NFR001), in milliseconds. */
export const MAX_STOCK_DELAY_MS = 30_000;

/**
 * Best-effort IDs of a message that failed validation, for the log.
 *
 * The message is not trusted at this point, so every field may be missing.
 */
const describeMessage = (message: unknown): string => {
  const { event_id: eventId, data } = (message ?? {}) as {
    event_id?: unknown;
    data?: { sku?: unknown };
  };

  return `event_id ${String(eventId ?? 'unknown')}, sku ${String(data?.sku ?? 'unknown')}`;
};

/**
 * Saves the available stock of a product from every valid
 * stock.level_changed event (WS-TR003).
 *
 * The event carries the whole stock of one SKU, not a delta, so applying it
 * is idempotent. The timestamp prevents older events from overwriting newer
 * stock information. The database is injected so tests can use their own
 * test database.
 */
export class StockLevelConsumer {
  /**
   * @param db - Prisma client of the webshop database.
   * @param now - The current time, replaceable in tests.
   */
  constructor(
    private readonly db: PrismaClient,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /**
   * Validates one stock.level_changed message and saves its quantity_available
   * as the product's cached stock level, together with the event's occurred_at.
   *
   * Invalid messages and events about unknown SKUs are logged and ignored.
   *
   * @param message - The parsed message body, not trusted yet.
   * @throws When saving fails, so the message is not acked.
   */
  async handle(message: unknown): Promise<void> {
    const result = StockLevelChangedEvent.safeParse(message);

    if (!result.success) {
      console.error(
        `Rejected stock level (${describeMessage(message)}): it does not match the event contract\n${z.prettifyError(result.error)}`,
      );
      return;
    }

    await this.save(result.data);
  }

  /**
   * Saves the stock only when the incoming event is newer than the
   * currently cached stock information.
   */
  private async save(
    { event_id: eventId, occurred_at: occurredAt, data }: StockLevelChangedEvent,
  ): Promise<void> {
    const updatedAt = new Date(occurredAt);

    const { count } = await this.db.product.updateMany({
      where: {
        sku: data.sku,
        OR: [
          { stockUpdatedAt: null },
          { stockUpdatedAt: { lt: updatedAt } },
        ],
      },
      data: {
        cachedStockLevel: data.quantity_available,
        stockUpdatedAt: updatedAt,
      },
    });

    if (count === 1) {
      // The time between the stock change in the warehouse and saving it here (WS-NFR001)
      const delayMs = this.now().getTime() - updatedAt.getTime();
      const delay = `${(delayMs / 1000).toFixed(1)} s`;

      console.log(
        `Stock of ${data.sku} saved: ${data.quantity_available} available, ${delay} after it changed (event_id ${eventId})`,
      );
      if (delayMs > MAX_STOCK_DELAY_MS) {
        console.warn(
          `Stock of ${data.sku} was saved ${delay} after it changed, more than the ${MAX_STOCK_DELAY_MS / 1000} s of WS-NFR001 (event_id ${eventId})`,
        );
      }
      return;
    }

    console.log(
      `Ignored stock level of ${data.sku} (event_id ${eventId}): not a product in the catalogue or event is not newer than cached stock`,
    );
  }
}

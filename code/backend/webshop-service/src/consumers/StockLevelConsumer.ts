/**
 * Keeps the webshop's copy of the stock up to date from the warehouse's events.
 *
 * @module consumers/StockLevelConsumer
 */
import { z } from 'zod';
import type { PrismaClient } from '../generated/prisma/client.js';
import { StockLevelChangedEvent } from '../messaging/schemas.js';

/**
 * Best-effort IDs of a message that failed validation, for the log.
 *
 * The message is not trusted at this point, so every field may be missing.
 */
const describeMessage = (message: unknown): string => {
  const { event_id: eventId, data } = (message ?? {}) as { event_id?: unknown; data?: { sku?: unknown } };
  return `event_id ${String(eventId ?? 'unknown')}, sku ${String(data?.sku ?? 'unknown')}`;
};

/**
 * Saves the available stock of a product from every valid `stock.level_changed` event (WS-TR003).
 *
 * The event carries the whole stock of one SKU, not a delta, so applying it is idempotent: a
 * duplicate delivery changes nothing, which is why no list of processed `event_id`s is needed
 * (API Message Design, Reliability). The database is injected so tests can use their own test database.
 */
export class StockLevelConsumer {
  /** @param db - Prisma client of the webshop database. */
  constructor(private readonly db: PrismaClient) {}

  /**
   * Validates one `stock.level_changed` message and saves its `quantity_available` as the
   * product's cached stock level, together with the event's `occurred_at`.
   *
   * An invalid message is logged and not saved. It resolves normally, so the message is acked and
   * not redelivered: it would fail the same way every time. The same goes for an event about an
   * unknown SKU (the catalogue is fixed at six products, WS-FR001).
   *
   * @param message - The parsed message body, not trusted yet.
   * @throws When saving fails, so the message is not acked.
   */
  async handle(message: unknown): Promise<void> {
    const result = StockLevelChangedEvent.safeParse(message);
    if (!result.success) {
      console.error(`Rejected stock level (${describeMessage(message)}): it does not match the event contract\n${z.prettifyError(result.error)}`);
      return;
    }

    await this.save(result.data);
  }

  /** Saves the stock of the product the event is about, when the catalogue has that product. */
    private async save({ event_id: eventId, occurred_at: occurredAt, data }: StockLevelChangedEvent): Promise<void> {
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
      console.log(`Stock of ${data.sku} saved: ${data.quantity_available} available (event_id ${eventId})`);
      return;
    }

    console.log(`Ignored stock level of ${data.sku} (event_id ${eventId}): product not found or event is not newer than cached stock`);
  }
}

/**
 * What the Control Tower does per event type.
 *
 * @module handlers
 */
import { orderReceivedSchema, stockLevelChangedSchema, type EventEnvelope } from './events.js';
import { handleOrderReceived } from './handleOrderReceived.js';
import { handleStockLevelChanged } from './handleStockLevelChanged.js';
import { prisma } from './lib/prisma.js';
import type { OrderStatus } from './generated/prisma/enums.js';

/** Handles one event. */
export type Handler = (event: EventEnvelope) => Promise<void>;

/**
 * Builds a handler that moves the order of the event to `status` (factory function),
 * and to `partner` when the next step is someone else's job,
 * so every status event is one line in the map below.
 *
 * @param status - The status the order gets.
 * @param partner - The partner that has to act next. Without it, the responsible partner stays the same.
 */
function setStatus(status: OrderStatus, partner?: EventEnvelope['producer']): Handler {
  return async (event) => {
    await prisma.trackedOrder.update({
      where: { orderId: event.correlation_id },
      // connect finds the partner by name, as in handleOrderReceived
      data: { currentStatus: status, ...(partner && { responsiblePartner: { connect: { name: partner } } }) },
    });
  };
}

/** One handler per event type (Strategy pattern): a new event type is one new line, not a new if/else. */
export const handlers: Record<string, Handler> = {
  // parse throws before anything is saved when the data breaks the contract
  'order.received': (event) => handleOrderReceived(orderReceivedSchema.parse(event.data), new Date(event.occurred_at)),
  'stock.reserved': setStatus('STOCK_RESERVED'),
  'stock.level_changed': (event) =>
    handleStockLevelChanged(stockLevelChangedSchema.parse(event.data), new Date(event.occurred_at)),
  'print.requested': setStatus('SENT_TO_PRINT', 'PRINTZ'),
};

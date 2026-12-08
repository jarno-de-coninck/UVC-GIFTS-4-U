/**
 * What the Control Tower does per event type.
 *
 * @module handlers
 */
import { orderReceivedSchema, type EventEnvelope } from './events.js';
import { handleOrderReceived } from './handleOrderReceived.js';

/** Handles one event. */
export type Handler = (event: EventEnvelope) => Promise<void>;

/** One handler per event type (Strategy pattern): a new event type is one new line, not a new if/else. */
export const handlers: Record<string, Handler> = {
  // parse throws before anything is saved when the data breaks the contract
  'order.received': (event) => handleOrderReceived(orderReceivedSchema.parse(event.data), new Date(event.occurred_at)),
};

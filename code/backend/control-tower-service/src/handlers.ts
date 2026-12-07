/**
 * What the Control Tower does per event type.
 *
 * @module handlers
 */
import type { EventEnvelope, OrderReceived } from './events.js';
import { handleOrderReceived } from './handleOrderReceived.js';

/** Handles one event. */
export type Handler = (event: EventEnvelope) => Promise<void>;

/** One handler per event type (Strategy pattern): a new event type is one new line, not a new if/else. */
export const handlers: Record<string, Handler> = {
  'order.received': (event) => handleOrderReceived(event.data as OrderReceived),
};

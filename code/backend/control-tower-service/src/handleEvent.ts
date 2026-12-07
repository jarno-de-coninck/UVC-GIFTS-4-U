/**
 * Entry point for every event the Control Tower receives.
 *
 * @module handleEvent
 */
import type { EventEnvelope } from './events.js';
import { handlers } from './handlers.js';

/**
 * Runs the handler for the event's type. Event types without a handler are skipped.
 *
 * @param event - The received message.
 */
export async function handleEvent(event: EventEnvelope): Promise<void> {
  await handlers[event.event_type]?.(event);
}

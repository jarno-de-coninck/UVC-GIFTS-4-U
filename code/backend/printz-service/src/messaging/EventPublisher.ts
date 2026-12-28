/**
 * Publishes PRINTZ events, but only after they pass the shared event contract.
 *
 * @module messaging/EventPublisher
 */
import { z } from 'zod';
import { PrintzEvent } from './schemas.js';
import { EXCHANGE } from './topology.js';

/**
 * Anything that can put a message on an exchange.
 *
 * The publisher depends on this interface instead of on RabbitMQ directly, so
 * tests can pass in a fake one.
 */
export interface MessageSender {
  /**
   * @param exchange - Exchange to publish to.
   * @param routingKey - Routing key; for PRINTZ events this is the `event_type`.
   * @param message - The validated event.
   * @returns Resolves once the broker has the message; rejects when it was not sent.
   */
  send(exchange: string, routingKey: string, message: PrintzEvent): Promise<void>;
}

/**
 * Validates every event against {@link PrintzEvent} before sending it.
 *
 * An invalid event is never published: consumers would otherwise have to
 * deal with a message that breaks the contract. It is logged instead, with
 * the fields that are wrong.
 *
 * @example
 * const publisher = new EventPublisher(sender);
 * await publisher.publish(printStartedEvent); // true when sent
 */
export class EventPublisher {
  /** @param sender - Where valid events are sent. */
  constructor(private readonly sender: MessageSender) {}

  /**
   * Publishes the event to the shared exchange, with its `event_type` as routing key.
   *
   * Takes `unknown` on purpose: checking the shape is this method's job.
   *
   * @param event - The event to publish.
   * @returns `true` when the event was valid and sent, `false` when it was rejected.
   * @throws When the sender could not send it, e.g. while RabbitMQ is down.
   */
  async publish(event: unknown): Promise<boolean> {
    const result = PrintzEvent.safeParse(event);

    if (!result.success) {
      const eventType = (event as { event_type?: unknown } | null)?.event_type ?? 'unknown event';
      console.error(`Not publishing ${String(eventType)}: it does not match the event contract\n${z.prettifyError(result.error)}`);
      return false;
    }

    await this.sender.send(EXCHANGE, result.data.event_type, result.data);
    return true;
  }
}

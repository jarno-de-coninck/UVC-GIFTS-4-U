/**
 * Publishes the webshop's events, but only after they pass the shared event contract.
 *
 * @module messaging/EventPublisher
 */
import { z } from 'zod';
import { OrderReceivedEvent } from './schemas.js';
import { EXCHANGE } from './topology.js';

/** Anything that can put a message on an exchange, so tests can pass in a fake one. */
export interface MessageSender {
  /**
   * @param exchange - Exchange to publish to.
   * @param routingKey - The `event_type` of the message.
   * @param message - The validated event.
   * @returns Resolves once the broker has the message; rejects when it was not sent.
   */
  send(exchange: string, routingKey: string, message: OrderReceivedEvent): Promise<void>;
}

/** Checks every event against the contract before sending it. An invalid event is logged and never sent. */
export class EventPublisher {
  /** @param sender - Where valid events are sent. */
  constructor(private readonly sender: MessageSender) {}

  /**
   * Publishes the event to the shared exchange, with its `event_type` as routing key.
   *
   * @param event - The event to publish; `unknown`, because checking the shape is this method's job.
   * @returns `true` when the event was valid and sent, `false` when it was rejected.
   * @throws When the sender could not send it, for example while RabbitMQ is down.
   */
  async publish(event: unknown): Promise<boolean> {
    const result = OrderReceivedEvent.safeParse(event);

    if (!result.success) {
      const { event_id: id, event_type: type } = (event ?? {}) as { event_id?: unknown; event_type?: unknown };
      console.error(
        `Not publishing ${String(type)} (event_id ${String(id)}): it does not match the event contract\n${z.prettifyError(result.error)}`,
      );
      return false;
    }

    await this.sender.send(EXCHANGE, result.data.event_type, result.data);
    return true;
  }
}

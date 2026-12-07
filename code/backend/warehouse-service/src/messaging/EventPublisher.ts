import { z } from 'zod';
import { WarehouseEvent } from './schemas.js';
import { EXCHANGE } from './topology.js';

export interface MessageSender {
  send(exchange: string, routingKey: string, message: WarehouseEvent): Promise<void>;
}

export class EventPublisher {
  constructor(private readonly sender: MessageSender) {}

  async publish(event: unknown): Promise<boolean> {
    const result = WarehouseEvent.safeParse(event);

    if (!result.success) {
      const eventType = (event as { event_type?: unknown } | null)?.event_type ?? 'unknown event';
      console.error(
        `Skipping invalid warehouse event (${String(eventType)}):\n${z.prettifyError(result.error)}`,
      );
      return false;
    }

    await this.sender.send(EXCHANGE, result.data.event_type, result.data);
    return true;
  }
}

import { z } from 'zod';
import type { PrismaClient } from '../generated/prisma/client.js';
import { OrderReceivedEvent } from '../messaging/incomingSchemas.js';
import { reserveOrder, type ReserveOrderResult } from '../services/reservationService.js';

export class OrderConsumer {
  constructor(private readonly db: PrismaClient) {}

  async handle(message: unknown): Promise<ReserveOrderResult | null> {
    const parsed = OrderReceivedEvent.safeParse(message);
    if (!parsed.success) {
      console.error(
        `Ignoring invalid order.received message:\n${z.prettifyError(parsed.error)}`,
      );
      return null;
    }

    return reserveOrder(parsed.data, this.db);
  }
}

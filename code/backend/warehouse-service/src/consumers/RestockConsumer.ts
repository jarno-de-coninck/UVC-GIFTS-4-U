import { z } from 'zod';
import type { PrismaClient } from '../generated/prisma/client.js';
import { prisma } from '../lib/prisma.js';
import { IncomingRestockEvent } from '../messaging/incomingSchemas.js';
import { RoutingKey } from '../messaging/topology.js';
import {
  handleRestockConfirmed,
  handleRestockDelayed,
  handleRestockDispatched,
} from '../services/restockDeliveryService.js';

export class RestockConsumer {
  constructor(private readonly db: PrismaClient = prisma) {}

  async handle(message: unknown): Promise<boolean> {
    const parsed = IncomingRestockEvent.safeParse(message);
    if (!parsed.success) {
      console.error(
        `Rejected invalid restock message:\n${z.prettifyError(parsed.error)}`,
      );
      return false;
    }

    switch (parsed.data.event_type) {
      case RoutingKey.RESTOCK_CONFIRMED:
        return handleRestockConfirmed(parsed.data, this.db);
      case RoutingKey.RESTOCK_DISPATCHED:
        return handleRestockDispatched(parsed.data, this.db);
      case RoutingKey.RESTOCK_DELAYED:
        return handleRestockDelayed(parsed.data, this.db);
    }
  }
}

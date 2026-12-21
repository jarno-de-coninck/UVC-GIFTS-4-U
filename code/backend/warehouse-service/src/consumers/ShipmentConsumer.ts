import { z } from 'zod';
import type { PrismaClient } from '../generated/prisma/client.js';
import { prisma } from '../lib/prisma.js';
import { ShipmentDeliveredEvent } from '../messaging/incomingSchemas.js';
import {
  handleRestockShipmentDelivered,
  type RestockDeliveryResult,
} from '../services/restockDeliveryService.js';

export class ShipmentConsumer {
  constructor(private readonly db: PrismaClient = prisma) {}

  async handle(message: unknown): Promise<RestockDeliveryResult | null> {
    const parsed = ShipmentDeliveredEvent.safeParse(message);
    if (!parsed.success) {
      console.error(
        `Rejected invalid shipment.delivered message:\n${z.prettifyError(parsed.error)}`,
      );
      return null;
    }

    return handleRestockShipmentDelivered(parsed.data, this.db);
  }
}

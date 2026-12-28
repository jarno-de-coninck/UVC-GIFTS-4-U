import { z } from 'zod';
import type { PrismaClient } from '../generated/prisma/client.js';
import { prisma } from '../lib/prisma.js';
import {
  ReturnResolvedEvent,
  ReturnShipmentDeliveredEvent,
} from '../messaging/returnSchemas.js';
import {
  processReturnDelivery,
  processReturnResolved,
  type ProcessReturnDeliveryResult,
  type RegisterReturnResult,
} from '../services/returnService.js';

export class ReturnConsumer {
  constructor(private readonly db: PrismaClient = prisma) {}

  async handle(message: unknown): Promise<RegisterReturnResult | null> {
    const parsed = ReturnResolvedEvent.safeParse(message);
    if (!parsed.success) {
      console.error(
        `Rejected invalid return.resolved message:\n${z.prettifyError(parsed.error)}`,
      );
      return null;
    }

    return processReturnResolved(parsed.data, this.db);
  }

  async handleShipmentDelivered(message: unknown): Promise<ProcessReturnDeliveryResult | null> {
    const parsed = ReturnShipmentDeliveredEvent.safeParse(message);
    if (!parsed.success) {
      console.error(
        `Rejected invalid shipment.delivered message:\n${z.prettifyError(parsed.error)}`,
      );
      return null;
    }

    return processReturnDelivery(parsed.data, this.db);
  }
}

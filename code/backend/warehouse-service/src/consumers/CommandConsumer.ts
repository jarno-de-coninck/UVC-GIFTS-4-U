import { z } from 'zod';
import type { PrismaClient } from '../generated/prisma/client.js';
import { prisma } from '../lib/prisma.js';
import { ControlTowerCommandEvent } from '../messaging/commandSchemas.js';
import { RoutingKey } from '../messaging/topology.js';
import {
  handleOrderPriorityChanged,
  handleReprintRequested,
  handleRestockExtraRequested,
} from '../services/commandService.js';

export class CommandConsumer {
  constructor(private readonly db: PrismaClient = prisma) {}

  async handle(message: unknown) {
    const parsed = ControlTowerCommandEvent.safeParse(message);
    if (!parsed.success) {
      console.error(
        `Rejected invalid Control Tower command:\n${z.prettifyError(parsed.error)}`,
      );
      return null;
    }

    switch (parsed.data.event_type) {
      case RoutingKey.RESTOCK_EXTRA_REQUESTED:
        return handleRestockExtraRequested(parsed.data, this.db);
      case RoutingKey.REPRINT_REQUESTED:
        return handleReprintRequested(parsed.data, this.db);
      case RoutingKey.ORDER_PRIORITY_CHANGED:
        return handleOrderPriorityChanged(parsed.data, this.db);
    }
  }
}

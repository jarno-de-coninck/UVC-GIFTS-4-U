import { z } from 'zod';
import type { PrismaClient } from '../generated/prisma/client.js';
import { prisma } from '../lib/prisma.js';
import { ReturnResolvedEvent } from '../messaging/returnSchemas.js';
import { processReturnResolved, type ProcessReturnResult } from '../services/returnService.js';

export class ReturnConsumer {
  constructor(private readonly db: PrismaClient = prisma) {}

  async handle(message: unknown): Promise<ProcessReturnResult | null> {
    const parsed = ReturnResolvedEvent.safeParse(message);
    if (!parsed.success) {
      console.error(
        `Rejected invalid return.resolved message:\n${z.prettifyError(parsed.error)}`,
      );
      return null;
    }

    return processReturnResolved(parsed.data, this.db);
  }
}

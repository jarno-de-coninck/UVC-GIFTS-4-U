import type { PrismaClient } from '../generated/prisma/client.js';
import { prisma } from '../lib/prisma.js';
import type { OrderReceivedEvent } from '../messaging/incomingSchemas.js';
import { reserveOrder, type ReserveOrderResult } from './reservationService.js';

export interface PriorityReservationOutcome {
  orderId: string;
  isPriority: boolean;
  result: ReserveOrderResult;
}

export function sortOrdersByPriority(
  events: readonly OrderReceivedEvent[],
): OrderReceivedEvent[] {
  return events
    .map((event, index) => ({ event, index }))
    .sort((a, b) => {
      if (a.event.data.is_priority !== b.event.data.is_priority) {
        return a.event.data.is_priority ? -1 : 1;
      }
      const timeDiff = Date.parse(a.event.occurred_at) - Date.parse(b.event.occurred_at);
      if (timeDiff !== 0) {
        return timeDiff;
      }
      return a.index - b.index;
    })
    .map(({ event }) => event);
}

export async function reserveOrdersByPriority(
  events: readonly OrderReceivedEvent[],
  db: PrismaClient = prisma,
): Promise<PriorityReservationOutcome[]> {
  const ordered = sortOrdersByPriority(events);
  const outcomes: PriorityReservationOutcome[] = [];

  for (const event of ordered) {
    const result = await reserveOrder(event, db);
    outcomes.push({
      orderId: event.data.order_id,
      isPriority: event.data.is_priority,
      result,
    });
  }

  return outcomes;
}

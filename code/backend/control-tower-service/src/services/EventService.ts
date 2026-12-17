/**
 * Reading the event log of an order for the REST API.
 *
 * @module services/EventService
 */
import { prisma } from '../lib/prisma.js';
import { NotFoundError } from '../lib/errors.js';
import type { OrderEvent as OrderEventRow, Partner } from '../generated/prisma/client.js';
import type { OrderEvent, Page, Pagination } from '../types/index.js';

/** Maps a database row with its partner to the OrderEvent resource of the API spec, in snake_case. */
const toOrderEvent = (event: OrderEventRow & { partner: Partner }): OrderEvent => ({
  event_id: event.eventId,
  event_type: event.eventType,
  occurred_at: event.occurredAt.toISOString(),
  // The spec returns partner_id as the partner name (products/api-specification.md, OrderEvent)
  producer: event.partner.name,
  payload: event.payload,
});

/** Reads the event log and returns it as API resources. */
export class EventService {
  /**
   * One page of the timeline of an order: its events in time order, oldest first.
   *
   * @param orderId - The id of the order.
   * @param pagination - Which page, and how many events per page.
   * @throws {NotFoundError} When the Control Tower doesn't know the order.
   */
  async listOrderEvents(orderId: string, { page, pageSize }: Pagination): Promise<Page<OrderEvent>> {
    // An unknown order is a 404, not an empty timeline
    if (!(await prisma.trackedOrder.findUnique({ where: { orderId } }))) throw new NotFoundError(`Order ${orderId} not found.`);
    // One transaction, so the page and the total come from the same moment
    const [events, total] = await prisma.$transaction([
      prisma.orderEvent.findMany({
        where: { orderId },
        // event_id breaks ties between events in the same second, so the order and the pages never change between requests
        orderBy: [{ occurredAt: 'asc' }, { eventId: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { partner: true },
      }),
      prisma.orderEvent.count({ where: { orderId } }),
    ]);
    return { data: events.map(toOrderEvent), page, page_size: pageSize, total };
  }
}

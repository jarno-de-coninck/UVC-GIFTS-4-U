/**
 * Reading tracked orders for the REST API.
 *
 * @module services/OrderService
 */
import { prisma } from '../lib/prisma.js';
import type { TrackedOrder as TrackedOrderRow } from '../generated/prisma/client.js';
import type { Page, Pagination, TrackedOrder } from '../types/index.js';

/** Maps a database row to the TrackedOrder resource of the API spec, in snake_case. */
const toTrackedOrder = (order: TrackedOrderRow): TrackedOrder => ({
  order_id: order.orderId,
  order_number: order.orderNumber,
  customer_type: order.customerType,
});

/** Reads tracked orders and returns them as API resources. */
export class OrderService {
  /**
   * One page of the orders for the overview, sorted by order number so every page stays the same.
   *
   * @param pagination - Which page, and how many orders per page.
   */
  async listOrders({ page, pageSize }: Pagination): Promise<Page<TrackedOrder>> {
    // One transaction, so the page and the total come from the same moment
    const [orders, total] = await prisma.$transaction([
      prisma.trackedOrder.findMany({ orderBy: { orderNumber: 'asc' }, skip: (page - 1) * pageSize, take: pageSize }),
      prisma.trackedOrder.count(),
    ]);
    return { data: orders.map(toTrackedOrder), page, page_size: pageSize, total };
  }
}

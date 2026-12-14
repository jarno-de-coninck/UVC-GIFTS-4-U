/**
 * Reading the restock orders at Hong Kong Novelty Goods for the REST API (US-CT-24).
 *
 * @module services/RestockService
 */
import { prisma } from '../lib/prisma.js';
import type { RestockOrder } from '../generated/prisma/client.js';
import type { Page, Pagination, RestockOverview } from '../types/index.js';

/** Maps a database row to the RestockOverview resource of the API spec, in snake_case. */
const toRestockOverview = (restock: RestockOrder): RestockOverview => ({
  restock_order_id: restock.restockOrderId,
  sku: restock.sku,
  quantity_ordered: restock.quantityOrdered,
  status: restock.status,
  expected_delivery_date: restock.expectedDeliveryDate?.toISOString() ?? null,
  delay_reason: restock.delayReason,
  last_updated_at: restock.lastUpdatedAt.toISOString(),
});

/** Reads the restock orders and returns them as API resources. */
export class RestockService {
  /**
   * One page of the open restock orders: delivered ones are in stock already, so they are left out (US-CT-24 AC6).
   * The first to arrive comes first; one without an expected date yet comes last, and the id keeps every page the same.
   *
   * @param pagination - Which page, and how many restock orders per page.
   */
  async listOpenRestockOrders({ page, pageSize }: Pagination): Promise<Page<RestockOverview>> {
    const where = { status: { not: 'DELIVERED' } } as const;
    // One transaction, so the page and the total come from the same moment
    const [restocks, total] = await prisma.$transaction([
      prisma.restockOrder.findMany({
        where,
        orderBy: [{ expectedDeliveryDate: { sort: 'asc', nulls: 'last' } }, { restockOrderId: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.restockOrder.count({ where }),
    ]);
    return { data: restocks.map(toRestockOverview), page, page_size: pageSize, total };
  }
}

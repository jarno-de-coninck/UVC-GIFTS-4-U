/**
 * Reading the issues partners reported on orders for the REST API (US-CT-31).
 *
 * @module services/ExceptionService
 */
import { prisma } from '../lib/prisma.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { OrderStatus } from '../generated/prisma/enums.js';
import type { ExceptionFilters, ListedException, OrderException, Page, Pagination } from '../types/index.js';

const responsiblePartner = { select: { name: true } };

/** What is loaded with every issue of the list: its responsible partner and its order. */
const include = {
  responsiblePartner,
  order: { select: { orderNumber: true, currentStatus: true } },
} satisfies Prisma.OrderExceptionInclude;

/** The expected delivery date per SKU of the open restock orders (US-CT-19 AC3). Only the earliest per SKU. */
export type RestockDates = Map<string, Date>;

/** Loads the {@link RestockDates}: the restock orders that are not delivered yet and have an expected date. */
export async function findRestockDates(): Promise<RestockDates> {
  const restocks = await prisma.restockOrder.findMany({
    where: { status: { not: 'DELIVERED' }, expectedDeliveryDate: { not: null } },
    // Latest first: a Map keeps the last value per key, so the earliest date wins
    orderBy: { expectedDeliveryDate: 'desc' },
    select: { sku: true, expectedDeliveryDate: true },
  });
  return new Map(restocks.flatMap(({ sku, expectedDeliveryDate }) => (expectedDeliveryDate ? [[sku, expectedDeliveryDate]] : [])));
}

/**
 * Maps a database row to the OrderException resource of the API spec, in snake_case.
 *
 * @param exception - The issue, with the name of its responsible partner.
 * @param currentStatus - The status of its order.
 * @param restockDates - When each short SKU comes back.
 */
export const toOrderException = (
  exception: Prisma.OrderExceptionGetPayload<{ include: { responsiblePartner: typeof responsiblePartner } }>,
  currentStatus: OrderStatus,
  restockDates: RestockDates,
): OrderException => ({
  exception_id: exception.exceptionId,
  exception_type: exception.exceptionType,
  revised_delivery_date: exception.revisedDeliveryDate?.toISOString() ?? null,
  sku: exception.sku,
  // Only an out-of-stock issue has a SKU, so only a shortage waits for a restock. And only while the order waits
  // for stock: once it is reserved the restock no longer matters, even while the issue is still open, as in the overview
  expected_restock_date:
    currentStatus === 'ORDER_RECEIVED' && exception.sku ? (restockDates.get(exception.sku)?.toISOString() ?? null) : null,
  created_at: exception.createdAt.toISOString(),
  responsible_partner: exception.responsiblePartner?.name ?? null,
});

/** Reads the issues of every order. */
export class ExceptionService {
  /**
   * One page of the issues of all orders, also the resolved ones and those of delivered orders, newest first (US-CT-31 AC5).
   * The id keeps every page the same when two are reported at the same moment.
   *
   * @param pagination - Which page, and how many issues per page.
   * @param filters - Only the issues with this follow-up status; `total` then counts only those.
   */
  async listExceptions({ page, pageSize }: Pagination, { followUpStatus }: ExceptionFilters = {}): Promise<Page<ListedException>> {
    const where = { followUpStatus };
    // One transaction, so the page and the total come from the same moment
    const [exceptions, total] = await prisma.$transaction([
      prisma.orderException.findMany({
        where,
        include,
        orderBy: [{ createdAt: 'desc' }, { exceptionId: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.orderException.count({ where }),
    ]);
    const restockDates = await findRestockDates();
    const data = exceptions.map(({ order, ...exception }) => ({
      ...toOrderException(exception, order.currentStatus, restockDates),
      order_id: exception.orderId,
      order_number: order.orderNumber,
      reason: exception.reason,
      follow_up_status: exception.followUpStatus,
    }));
    return { data, page, page_size: pageSize, total };
  }
}

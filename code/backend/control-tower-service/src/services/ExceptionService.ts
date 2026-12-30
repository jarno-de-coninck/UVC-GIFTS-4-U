/**
 * Reading and following up the issues partners reported on orders for the REST API (US-CT-31).
 *
 * @module services/ExceptionService
 */
import { prisma } from '../lib/prisma.js';
import { NotFoundError } from '../lib/errors.js';
import { notifyOrdersChanged } from '../lib/live.js';
import { openOrders } from '../lib/orders.js';
import type { ExceptionRequest } from '../lib/exceptionRequest.js';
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

/** Maps an issue loaded with {@link include} to the OrderException of `/exceptions`: with its order and its follow-up. */
const toListedException = (
  { order, ...exception }: Prisma.OrderExceptionGetPayload<{ include: typeof include }>,
  restockDates: RestockDates,
): ListedException => ({
  ...toOrderException(exception, order.currentStatus, restockDates),
  order_id: exception.orderId,
  order_number: order.orderNumber,
  reason: exception.reason,
  follow_up_status: exception.followUpStatus,
  assigned_to: exception.assignedTo,
});

/** Reads the issues of every order and follows them up. */
export class ExceptionService {
  /**
   * One page of the issues of all orders, also the resolved ones and those of delivered orders, newest first (US-CT-31 AC5).
   * The id keeps every page the same when two are reported at the same moment.
   *
   * @param pagination - Which page, and how many issues per page.
   * @param filters - Only the issues with one of these follow-up statuses, or only those of open orders; `total` then counts only those.
   */
  async listExceptions(
    { page, pageSize }: Pagination,
    { followUpStatuses, openOrdersOnly }: ExceptionFilters = {},
  ): Promise<Page<ListedException>> {
    // An undefined filter filters nothing
    const where = { followUpStatus: { in: followUpStatuses }, order: openOrdersOnly ? openOrders : undefined };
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
    return { data: exceptions.map((exception) => toListedException(exception, restockDates)), page, page_size: pageSize, total };
  }

  /**
   * Assigns an issue or changes its follow-up status (US-CT-31 AC1, AC3), and tells every open page.
   * A resolved issue is no longer an open issue of its order (AC4); with another status it is open again.
   *
   * @param exceptionId - The id of the issue.
   * @param change - The new assignee (null removes it) and follow-up status; a field that is left out stays the same.
   * @throws {NotFoundError} When the issue does not exist.
   */
  async updateException(exceptionId: string, { assigned_to, follow_up_status }: ExceptionRequest): Promise<ListedException> {
    const current = await prisma.orderException.findUnique({ where: { exceptionId } });
    if (!current) throw new NotFoundError(`Exception ${exceptionId} not found.`);
    const exception = await prisma.orderException.update({
      where: { exceptionId },
      data: {
        assignedTo: assigned_to,
        // Only with a new status, so assigning an issue never undoes the status someone else saves at the same moment
        followUpStatus: follow_up_status,
        resolvedAt: follow_up_status && (follow_up_status === 'RESOLVED' ? (current.resolvedAt ?? new Date()) : null),
      },
      include,
    });
    notifyOrdersChanged();
    return toListedException(exception, await findRestockDates());
  }
}

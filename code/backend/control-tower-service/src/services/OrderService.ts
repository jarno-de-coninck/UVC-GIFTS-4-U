/**
 * Reading tracked orders for the REST API.
 *
 * @module services/OrderService
 */
import { randomUUID } from 'node:crypto';
import { prisma } from '../lib/prisma.js';
import { ConflictError, NotFoundError } from '../lib/errors.js';
import { categoryOf } from '../handleEvent.js';
import { notifyOrdersChanged } from '../lib/live.js';
import { sendFlagEmail } from '../lib/flagEmail.js';
import { sendPartnerEmail } from '../lib/partnerEmail.js';
import type { FlagRequest } from '../lib/flagRequest.js';
import type { MessageRequest } from '../lib/messageRequest.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { OrderFilters, OrderReturn, Page, Pagination, TrackedOrder } from '../types/index.js';

/**
 * What is loaded with every order: the id, SKU and quantity of each of its items, the name of its responsible partner,
 * its exceptions that are not resolved, oldest first, each with the name of its responsible partner, and its newest return.
 */
const include = {
  items: { select: { id: true, sku: true, quantity: true } },
  responsiblePartner: { select: { name: true } },
  // The follow-up status, not resolved_at: PATCH /exceptions changes the follow-up status (api-specification.md)
  // The id decides between two issues reported at the same moment, so their order never changes between loads
  exceptions: {
    where: { followUpStatus: { not: 'RESOLVED' } },
    orderBy: [{ createdAt: 'asc' }, { exceptionId: 'asc' }],
    include: { responsiblePartner: { select: { name: true } } },
  },
  // Only the newest: the overview shows one return label per order (US-CT-12).
  // The id decides between two returns requested at the same moment, so the label never switches between loads
  returns: { orderBy: [{ requestedAt: 'desc' }, { returnId: 'asc' }], take: 1 },
} satisfies Prisma.TrackedOrderInclude;

/** A tracked order row as loaded with {@link include}. */
type TrackedOrderRow = Prisma.TrackedOrderGetPayload<{ include: typeof include }>;

/** Maps the newest return of an order to the OrderReturn of the API spec; null for an order without a return. */
const toOrderReturn = (orderReturn: TrackedOrderRow['returns'][number] | undefined): OrderReturn | null =>
  orderReturn
    ? { return_id: orderReturn.returnId, step: orderReturn.step, reason: orderReturn.reason, outcome: orderReturn.outcome }
    : null;

/** The expected delivery date per SKU of the open restock orders (US-CT-19 AC3). Only the earliest per SKU. */
type RestockDates = Map<string, Date>;

/** Loads the {@link RestockDates}: the restock orders that are not delivered yet and have an expected date. */
async function findRestockDates(): Promise<RestockDates> {
  const restocks = await prisma.restockOrder.findMany({
    where: { status: { not: 'DELIVERED' }, expectedDeliveryDate: { not: null } },
    // Latest first: a Map keeps the last value per key, so the earliest date wins
    orderBy: { expectedDeliveryDate: 'desc' },
    select: { sku: true, expectedDeliveryDate: true },
  });
  return new Map(restocks.flatMap(({ sku, expectedDeliveryDate }) => (expectedDeliveryDate ? [[sku, expectedDeliveryDate]] : [])));
}

/** Maps a database row to the TrackedOrder resource of the API spec, in snake_case. */
const toTrackedOrder = (order: TrackedOrderRow, restockDates: RestockDates): TrackedOrder => ({
  order_id: order.orderId,
  order_number: order.orderNumber,
  customer_type: order.customerType,
  is_priority: order.isPriority,
  skus: order.items.map((item) => item.sku),
  items: order.items.map((item) => ({ order_item_id: item.id, sku: item.sku, quantity: item.quantity })),
  current_status: order.currentStatus,
  promised_delivery_date: order.promisedDeliveryDate.toISOString(),
  last_updated_at: order.lastUpdatedAt.toISOString(),
  responsible_partner: order.responsiblePartner?.name ?? null,
  open_exceptions: order.exceptions.map((exception) => ({
    exception_id: exception.exceptionId,
    exception_type: exception.exceptionType,
    revised_delivery_date: exception.revisedDeliveryDate?.toISOString() ?? null,
    sku: exception.sku,
    // Only an out-of-stock issue has a SKU, so only a shortage waits for a restock. And only while the order waits
    // for stock: once it is reserved the restock no longer matters, even while the issue is still open, as in the overview
    expected_restock_date:
      order.currentStatus === 'ORDER_RECEIVED' && exception.sku
        ? (restockDates.get(exception.sku)?.toISOString() ?? null)
        : null,
    created_at: exception.createdAt.toISOString(),
    responsible_partner: exception.responsiblePartner?.name ?? null,
  })),
  latest_return: toOrderReturn(order.returns[0]),
  notes: order.notes,
  is_flagged: order.isFlagged,
});

/** The row of an event the Control Tower itself adds to the event history of an order, such as a priority change or a flag. */
const ownEvent = (orderId: string, eventType: string, payload: Prisma.InputJsonObject, eventId: string = randomUUID(), occurredAt = new Date()) =>
  ({
    eventId,
    eventType,
    category: categoryOf(eventType),
    payload,
    occurredAt,
    partner: { connect: { name: 'CONTROL_TOWER' } },
    order: { connect: { orderId } },
  }) satisfies Prisma.OrderEventCreateInput;

/**
 * The overview only lists open orders: an order is open until it is delivered, and again while
 * a return of it has no agreed outcome yet (US-CT-11 AC8) or while it is flagged (US-CT-25 AC1).
 */
export const openOrders = {
  OR: [{ currentStatus: { not: 'DELIVERED' } }, { returns: { some: { outcome: null } } }, { isFlagged: true }],
} satisfies Prisma.TrackedOrderWhereInput;

/**
 * The order of the overview: priority orders on top (US-CT-14 AC2, US-CT-16 AC2), the earliest promised
 * delivery date first within each group (US-CT-14 AC3), and the order number last, so every page stays the same.
 */
const overviewOrder = [
  { isPriority: 'desc' },
  { promisedDeliveryDate: 'asc' },
  { orderNumber: 'asc' },
] satisfies Prisma.TrackedOrderOrderByWithRelationInput[];

/**
 * The order of the orders affected by a short SKU: B2B above B2C (US-CT-23 AC3), then as in the overview.
 * Not by priority alone: a B2C order can be a priority order too (US-CT-16). 'B2B' sorts before 'B2C'.
 */
const affectedOrder = [{ customerType: 'asc' }, ...overviewOrder] satisfies Prisma.TrackedOrderOrderByWithRelationInput[];

/** Reads tracked orders and returns them as API resources. */
export class OrderService {
  /**
   * One page of the open orders for the overview, in the order of {@link overviewOrder}, also with a filter (US-CT-14 AC4).
   * With a SKU, the orders affected by that SKU, in the order of {@link affectedOrder}.
   *
   * @param pagination - Which page, and how many orders per page.
   * @param filters - Only the open orders that match, e.g. one status or one SKU.
   */
  async listOrders({ page, pageSize }: Pagination, { status, sku }: OrderFilters = {}): Promise<Page<TrackedOrder>> {
    // AND, so a filter on DELIVERED only finds delivered orders with an open return or a flag. An undefined filter filters nothing:
    // items must stay undefined without a SKU, because `some: {}` would leave out orders without items
    const where = {
      AND: [openOrders, { currentStatus: status, items: sku ? { some: { sku } } : undefined }],
    } satisfies Prisma.TrackedOrderWhereInput;
    // One transaction, so the page and the total come from the same moment. Both count only the matching orders
    const [orders, total] = await prisma.$transaction([
      prisma.trackedOrder.findMany({ where, include, orderBy: sku ? affectedOrder : overviewOrder, skip: (page - 1) * pageSize, take: pageSize }),
      prisma.trackedOrder.count({ where }),
    ]);
    const restockDates = await findRestockDates();
    return { data: orders.map((order) => toTrackedOrder(order, restockDates)), page, page_size: pageSize, total };
  }

  /**
   * One order for its detail page, also when it is delivered.
   *
   * @param orderId - The id of the order.
   * @throws {NotFoundError} When the Control Tower doesn't know the order.
   */
  async getOrder(orderId: string): Promise<TrackedOrder> {
    const order = await prisma.trackedOrder.findUnique({ where: { orderId }, include });
    if (!order) throw new NotFoundError(`Order ${orderId} not found.`);
    return toTrackedOrder(order, await findRestockDates());
  }

  /**
   * Saves the employee's note on an order, replacing the previous one (US-CT-21 AC8).
   * Also on a delivered order: a note about a complaint matters most then. Only for the Control Tower: no message to the partners.
   *
   * @param orderId - The id of the order.
   * @param notes - The new note; null clears it.
   * @throws {NotFoundError} When the Control Tower doesn't know the order.
   */
  async saveNotes(orderId: string, notes: string | null): Promise<TrackedOrder> {
    if (!(await prisma.trackedOrder.findUnique({ where: { orderId } }))) throw new NotFoundError(`Order ${orderId} not found.`);
    const order = await prisma.trackedOrder.update({ where: { orderId }, data: { notes }, include });
    return toTrackedOrder(order, await findRestockDates());
  }

  /**
   * Changes the priority of an order and tells the Warehouse and PRINTZ with `order.priority_changed` (US-CT-16).
   * The change and the message are saved in one transaction (outbox pattern, products/api-message-design.md):
   * the background job sends the message, also when RabbitMQ is down right now.
   * The message also goes in the event history of the order, with its time, reported by the Control Tower (US-CT-16 AC4),
   * and every open page is told, so it updates without a reload (US-CT-16 AC5).
   *
   * Nothing is saved or sent when the priority stays the same, so the partners only hear about real changes.
   *
   * @param orderId - The id of the order.
   * @param isPriority - True makes it a priority order, false a normal one.
   * @throws {NotFoundError} When the Control Tower doesn't know the order.
   * @throws {ConflictError} When the order is delivered: the partners are done with it (US-CT-16 AC1: an open order).
   */
  async setPriority(orderId: string, isPriority: boolean): Promise<TrackedOrder> {
    const current = await prisma.trackedOrder.findUnique({ where: { orderId } });
    if (!current) throw new NotFoundError(`Order ${orderId} not found.`);
    if (current.currentStatus === 'DELIVERED') throw new ConflictError(`Order ${current.orderNumber} is already delivered.`);
    if (current.isPriority === isPriority) return this.getOrder(orderId);
    // One id and one time for the message and its event in the history, so they are the same event, as for a partner action
    const eventId = randomUUID();
    const changedAt = new Date();
    const eventType = 'order.priority_changed';
    const payload = { order_id: orderId, is_priority: isPriority };
    const [order] = await prisma.$transaction([
      prisma.trackedOrder.update({ where: { orderId }, data: { isPriority }, include }),
      prisma.outboxEvent.create({ data: { eventId, eventType, correlationId: orderId, payload, createdAt: changedAt } }),
      prisma.orderEvent.create({ data: ownEvent(orderId, eventType, payload, eventId, changedAt) }),
    ]);
    // Every open page hears that something changed, so another browser shows the new priority without a reload (US-CT-16 AC5)
    notifyOrdersChanged();
    return toTrackedOrder(order, await findRestockDates());
  }

  /**
   * Emails a message about an order to a partner (US-CT-32 AC1), see {@link sendPartnerEmail}, and sends it as `partner.message.sent`.
   * Also for a delivered order: a question about a complaint comes after the delivery.
   * The message also goes in the event history of the order, with its time and the partner (US-CT-32 AC3).
   *
   * @param orderId - The id of the order.
   * @param message - The partner that gets the message, and its text.
   * @throws {NotFoundError} When the Control Tower doesn't know the order.
   * @throws When the email can't be sent. Nothing is saved then, so the employee can try again.
   */
  async sendMessage(orderId: string, message: MessageRequest): Promise<void> {
    const order = await prisma.trackedOrder.findUnique({ where: { orderId } });
    if (!order) throw new NotFoundError(`Order ${orderId} not found.`);
    // Before saving, so the event history never shows a message the partner didn't get
    await sendPartnerEmail(order.orderNumber, message);
    // One id and one time for the message and its event in the history, as for a priority change
    const eventId = randomUUID();
    const sentAt = new Date();
    const eventType = 'partner.message.sent';
    const payload = { message_id: randomUUID(), order_id: orderId, ...message };
    await prisma.$transaction([
      prisma.outboxEvent.create({ data: { eventId, eventType, correlationId: orderId, payload, createdAt: sentAt } }),
      prisma.orderEvent.create({ data: ownEvent(orderId, eventType, payload, eventId, sentAt) }),
    ]);
    notifyOrdersChanged();
  }

  /**
   * Flags an order with the issue the employee described (US-CT-25 AC1) and emails it, see {@link sendFlagEmail}.
   * Also a delivered order: a complaint comes after the delivery.
   * The issue goes in the event history of the order. Only for the Control Tower: no message to the partners.
   *
   * @param orderId - The id of the order.
   * @param flag - The issue the employee described, and the partner that has to solve it.
   * @throws {NotFoundError} When the Control Tower doesn't know the order.
   * @throws {ConflictError} When the order is already flagged, so a second issue is never dropped without telling the employee.
   */
  async flagOrder(orderId: string, flag: FlagRequest): Promise<TrackedOrder> {
    const current = await prisma.trackedOrder.findUnique({ where: { orderId } });
    if (!current) throw new NotFoundError(`Order ${orderId} not found.`);
    if (current.isFlagged) throw new ConflictError(`Order ${current.orderNumber} is already flagged.`);
    const order = await this.saveFlag(orderId, true, ownEvent(orderId, 'order.flagged', { order_id: orderId, ...flag }));
    // After saving, so no email goes out for a flag that wasn't saved. Not awaited: a slow mail server must not keep the employee waiting
    void sendFlagEmail(order.order_number, flag);
    return order;
  }

  /**
   * Removes the flag of an order, without an email (US-CT-25 AC5). Nothing changes when the order is not flagged.
   *
   * @param orderId - The id of the order.
   * @throws {NotFoundError} When the Control Tower doesn't know the order.
   */
  async unflagOrder(orderId: string): Promise<TrackedOrder> {
    const current = await this.getOrder(orderId);
    if (!current.is_flagged) return current;
    return this.saveFlag(orderId, false, ownEvent(orderId, 'order.unflagged', { order_id: orderId }));
  }

  /** Saves the flag and its event in one transaction, and tells every open page. */
  private async saveFlag(orderId: string, isFlagged: boolean, event: Prisma.OrderEventCreateInput): Promise<TrackedOrder> {
    const [order] = await prisma.$transaction([
      prisma.trackedOrder.update({ where: { orderId }, data: { isFlagged }, include }),
      prisma.orderEvent.create({ data: event }),
    ]);
    notifyOrdersChanged();
    return toTrackedOrder(order, await findRestockDates());
  }
}

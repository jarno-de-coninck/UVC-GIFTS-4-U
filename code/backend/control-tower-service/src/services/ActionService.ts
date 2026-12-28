/**
 * Starting actions at partners (products/api-message-design.md, Control Tower commands).
 *
 * @module services/ActionService
 */
import { randomUUID } from 'node:crypto';
import { prisma } from '../lib/prisma.js';
import { ConflictError, NotFoundError, ValidationError } from '../lib/errors.js';
import { shipmentSchema } from '../events.js';
import { categoryOf } from '../handleEvent.js';
import { notifyOrdersChanged } from '../lib/live.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { ActionRequest, ExtraRestockRequest, RedeliveryRequest, ReprintRequest } from '../lib/actionRequest.js';
import type { PartnerAction } from '../types/index.js';

/** A partner action row with the name of its partner. */
type PartnerActionRow = Prisma.PartnerActionGetPayload<{ include: { partner: { select: { name: true } } } }>;

/** Maps a database row to the PartnerAction resource of the API spec, in snake_case. */
const toPartnerAction = (action: PartnerActionRow): PartnerAction => ({
  action_id: action.actionId,
  order_id: action.orderId,
  partner: action.partner.name,
  action_type: action.actionType,
  status: action.status,
  notes: action.notes,
  triggered_at: action.triggeredAt.toISOString(),
});

/**
 * Saves an action and the command that starts it in one transaction (outbox pattern, products/api-message-design.md):
 * the background job sends the command, also when RabbitMQ is down right now.
 * An action about an order also goes in the event history of that order, with its time (US-CT-30 AC4),
 * and every open page hears that something changed, so its timeline shows it without a reload.
 *
 * @param orderId - The order the action is about; undefined for an extra restock, which is about an SKU.
 */
async function saveWithCommand(
  action: Prisma.PartnerActionCreateInput,
  command: Prisma.OutboxEventCreateInput,
  orderId?: string,
): Promise<PartnerAction> {
  // One id and one time for the command and its event in the history, so they are the same event
  const eventId = randomUUID();
  const sentAt = new Date();
  const saved = await prisma.$transaction(async (tx) => {
    const created = await tx.partnerAction.create({ data: action, include: { partner: { select: { name: true } } } });
    await tx.outboxEvent.create({ data: { ...command, eventId, createdAt: sentAt } });
    if (orderId) {
      await tx.orderEvent.create({
        data: {
          eventId,
          eventType: command.eventType,
          category: categoryOf(command.eventType),
          payload: command.payload,
          occurredAt: sentAt,
          partner: { connect: { name: 'CONTROL_TOWER' } },
          order: { connect: { orderId } },
        },
      });
    }
    return created;
  });
  notifyOrdersChanged();
  return toPartnerAction(saved);
}

/**
 * The tracking number of the newest parcel to the customer, from the DHL events of the order.
 * The event log keeps the data of every event, so the Control Tower doesn't store tracking numbers separately.
 *
 * @returns Undefined when DHL has not sent an event about a parcel to the customer yet.
 */
async function trackingNumberToCustomer(orderId: string): Promise<string | undefined> {
  const shipmentEvents = await prisma.orderEvent.findMany({
    where: { orderId, eventType: { startsWith: 'shipment.' } },
    orderBy: { occurredAt: 'desc' },
  });
  return shipmentEvents
    .map((event) => shipmentSchema.safeParse(event.payload).data)
    .find((shipment) => shipment?.leg === 'PRINTZ_TO_CUSTOMER')?.tracking_number;
}

/** Saves actions and the commands that start them. */
export class ActionService {
  /**
   * Starts the action the request asks for.
   *
   * @param request - The checked body of `POST /actions`.
   * @throws {NotFoundError} When the order, the order item or the SKU is not known.
   * @throws {ValidationError} When a reprint is for more than the customer ordered of that item.
   * @throws {ConflictError} When a re-delivery is not possible for the order right now.
   */
  async startAction(request: ActionRequest): Promise<PartnerAction> {
    switch (request.action_type) {
      case 'REPRINT':
        return this.requestReprint(request);
      case 'EXTRA_RESTOCK':
        return this.requestExtraRestock(request);
      case 'REDELIVERY':
        return this.requestRedelivery(request);
    }
  }

  /**
   * Sends `reprint.requested` to the Warehouse, which reserves a new blank product and sends `print.requested` with `is_reprint` true.
   *
   * @throws {NotFoundError} When the order doesn't have that order item.
   * @throws {ValidationError} When the quantity is more than the customer ordered of that item.
   */
  private async requestReprint(request: ReprintRequest): Promise<PartnerAction> {
    const item = await prisma.trackedOrderItem.findFirst({ where: { id: request.order_item_id, orderId: request.order_id } });
    if (!item) throw new NotFoundError(`Order item ${request.order_item_id} of order ${request.order_id} not found.`);
    if (request.quantity > item.quantity) {
      throw new ValidationError(`quantity: the customer ordered ${item.quantity}, so a reprint can't be for more.`);
    }
    // Known before saving, because the action and its command share it
    const actionId = randomUUID();
    return saveWithCommand(
      {
        actionId,
        actionType: 'REPRINT',
        notes: request.reason,
        order: { connect: { orderId: request.order_id } },
        partner: { connect: { name: 'WAREHOUSE' } },
      },
      {
        eventType: 'reprint.requested',
        correlationId: request.order_id,
        payload: {
          action_id: actionId,
          order_id: request.order_id,
          order_item_id: request.order_item_id,
          sku: item.sku,
          quantity: request.quantity,
          reason: request.reason,
        },
      },
      request.order_id,
    );
  }

  /**
   * Sends `restock.extra.requested` to the Warehouse, which orders the stock at Hong Kong Novelty Goods
   * and answers with `restock.ordered` with trigger type MANUAL.
   *
   * @throws {NotFoundError} When the Control Tower has no stock level for the SKU, so it doesn't know the product.
   */
  private async requestExtraRestock(request: ExtraRestockRequest): Promise<PartnerAction> {
    if (!(await prisma.stockSnapshot.findUnique({ where: { sku: request.sku } }))) {
      throw new NotFoundError(`No stock level known for SKU ${request.sku}.`);
    }
    const actionId = randomUUID();
    return saveWithCommand(
      // Not about one order, so no order
      { actionId, actionType: 'EXTRA_RESTOCK', notes: request.reason, partner: { connect: { name: 'WAREHOUSE' } } },
      {
        eventType: 'restock.extra.requested',
        // There is no order or restock order yet, so the action is what the message is about
        correlationId: actionId,
        payload: { action_id: actionId, sku: request.sku, quantity: request.quantity, reason: request.reason },
      },
    );
  }

  /**
   * Sends `shipment.redelivery.requested` to DHL with the tracking number of the parcel to the customer.
   *
   * @throws {NotFoundError} When the Control Tower doesn't know the order.
   * @throws {ConflictError} When the parcel is not on its way to the customer: not picked up yet, or already delivered.
   */
  private async requestRedelivery(request: RedeliveryRequest): Promise<PartnerAction> {
    const order = await prisma.trackedOrder.findUnique({ where: { orderId: request.order_id } });
    if (!order) throw new NotFoundError(`Order ${request.order_id} not found.`);
    // The same rule as the button on the order detail page; only DHL events about the parcel to the customer set IN_TRANSIT
    const trackingNumber = order.currentStatus === 'IN_TRANSIT' && (await trackingNumberToCustomer(request.order_id));
    if (!trackingNumber) throw new ConflictError(`Order ${order.orderNumber} is not on its way to the customer.`);
    const actionId = randomUUID();
    return saveWithCommand(
      {
        actionId,
        actionType: 'REDELIVERY',
        notes: request.reason,
        order: { connect: { orderId: request.order_id } },
        partner: { connect: { name: 'DHL' } },
      },
      {
        eventType: 'shipment.redelivery.requested',
        correlationId: request.order_id,
        payload: {
          action_id: actionId,
          order_id: request.order_id,
          tracking_number: trackingNumber,
          new_address: request.new_address,
          reason: request.reason,
        },
      },
      request.order_id,
    );
  }
}

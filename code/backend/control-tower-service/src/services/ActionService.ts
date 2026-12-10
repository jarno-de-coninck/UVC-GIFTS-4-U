/**
 * Starting actions at partners (products/api-message-design.md, Control Tower commands).
 *
 * @module services/ActionService
 */
import { randomUUID } from 'node:crypto';
import { prisma } from '../lib/prisma.js';
import { NotFoundError, ValidationError } from '../lib/errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { ActionRequest } from '../lib/actionRequest.js';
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

/** Saves actions and the commands that start them. */
export class ActionService {
  /**
   * Saves a reprint and its `reprint.requested` command in one transaction (outbox pattern, products/api-message-design.md):
   * the background job sends the command, also when RabbitMQ is down right now.
   * The command goes to the Warehouse, which reserves a new blank product and sends `print.requested` with `is_reprint` true.
   *
   * @param request - The checked body of `POST /actions`.
   * @throws {NotFoundError} When the order doesn't have that order item.
   * @throws {ValidationError} When the quantity is more than the customer ordered of that item.
   */
  async startAction(request: ActionRequest): Promise<PartnerAction> {
    const item = await prisma.trackedOrderItem.findFirst({ where: { id: request.order_item_id, orderId: request.order_id } });
    if (!item) throw new NotFoundError(`Order item ${request.order_item_id} of order ${request.order_id} not found.`);
    if (request.quantity > item.quantity) {
      throw new ValidationError(`quantity: the customer ordered ${item.quantity}, so a reprint can't be for more.`);
    }
    // Known before saving, because the action and its command share it
    const actionId = randomUUID();
    const [action] = await prisma.$transaction([
      prisma.partnerAction.create({
        data: {
          actionId,
          actionType: 'REPRINT',
          notes: request.reason,
          order: { connect: { orderId: request.order_id } },
          partner: { connect: { name: 'WAREHOUSE' } },
        },
        include: { partner: { select: { name: true } } },
      }),
      prisma.outboxEvent.create({
        data: {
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
      }),
    ]);
    return toPartnerAction(action);
  }
}

/**
 * What the Control Tower does per event type.
 *
 * @module handlers
 */
import { orderReceivedSchema, stockLevelChangedSchema, type EventEnvelope } from './events.js';
import { handleOrderReceived } from './handleOrderReceived.js';
import { handleStockLevelChanged } from './handleStockLevelChanged.js';
import { handleException } from './handleException.js';
import { handleReturnReceived, handleReturnRequested, handleReturnResolved } from './handleReturn.js';
import { handleRestockConfirmed, handleRestockDelayed, handleRestockOrdered } from './handleRestock.js';
import { prisma } from './lib/prisma.js';
import { OrderStatus } from './generated/prisma/enums.js';

/** The statuses in happy flow order: schema.prisma declares them in this order, so keep it that way. */
const HAPPY_FLOW = Object.values(OrderStatus);

/** Handles one event. */
export type Handler = (event: EventEnvelope) => Promise<void>;

/**
 * Builds a handler that moves the order of the event to `status` (factory function),
 * and to `partner` when the next step is someone else's job,
 * so every status event is one line in the map below.
 * An event about an order the Control Tower doesn't know only logs a warning; logEvent still saves it, without an order.
 * A late event for an earlier step changes nothing; logEvent still saves it too.
 *
 * @param status - The status the order gets.
 * @param partner - The partner that has to act next. Without it, the responsible partner stays the same.
 */
function setStatus(status: OrderStatus, partner?: EventEnvelope['producer']): Handler {
  return async (event) => {
    const order = await prisma.trackedOrder.findUnique({ where: { orderId: event.correlation_id } });
    if (!order) {
      console.warn(`Unknown order ${event.correlation_id}: ${event.event_type} not applied`);
      return;
    }
    // Messages can arrive late (products/api-message-design.md, Reliability): the status never moves back
    if (HAPPY_FLOW.indexOf(status) < HAPPY_FLOW.indexOf(order.currentStatus)) return;
    await prisma.trackedOrder.update({
      where: { orderId: order.orderId },
      // connect finds the partner by name, as in handleOrderReceived
      data: { currentStatus: status, ...(partner && { responsiblePartner: { connect: { name: partner } } }) },
    });
  };
}

/**
 * Wraps a handler so it only runs for the DHL leg from PRINTZ to the customer (decorator).
 * Shipments on the other legs (restocks, Warehouse → PRINTZ, returns) are only saved in the event log.
 *
 * @param handler - What to do for a shipment to the customer.
 */
function customerLegOnly(handler: Handler): Handler {
  return async (event) => {
    if (event.data.leg === 'PRINTZ_TO_CUSTOMER') await handler(event);
  };
}

/** One handler per event type (Strategy pattern): a new event type is one new line, not a new if/else. */
export const handlers: Record<string, Handler> = {
  // parse throws before anything is saved when the data breaks the contract
  'order.received': (event) => handleOrderReceived(orderReceivedSchema.parse(event.data), new Date(event.occurred_at)),
  'stock.reserved': setStatus('STOCK_RESERVED'),
  'stock.level_changed': (event) =>
    handleStockLevelChanged(stockLevelChangedSchema.parse(event.data), new Date(event.occurred_at)),
  'print.requested': setStatus('SENT_TO_PRINT', 'PRINTZ'),
  'print.started': setStatus('PRINTING'),
  'print.ready_to_ship': setStatus('READY_TO_SHIP', 'DHL'),
  // The Control Tower has no "picked up" status: once DHL has the parcel, it is on its way (products/api-message-design.md)
  'shipment.picked_up': customerLegOnly(setStatus('IN_TRANSIT')),
  'shipment.in_transit': customerLegOnly(setStatus('IN_TRANSIT')),
  'shipment.delivered': customerLegOnly(setStatus('DELIVERED')),
  // Problem events add an exception to the order and keep its status
  'stock.out_of_stock': handleException,
  'print.delayed': handleException,
  'print.failed': handleException,
  'shipment.delayed': handleException,
  'shipment.failed': handleException,
  // Return events follow the return of an order and keep its happy flow status
  'return.requested': handleReturnRequested,
  'return.resolved': handleReturnResolved,
  'return.received': handleReturnReceived,
  // Restock events follow a restock order of the Warehouse, not a customer order
  'restock.ordered': handleRestockOrdered,
  'restock.confirmed': handleRestockConfirmed,
  'restock.delayed': handleRestockDelayed,
};

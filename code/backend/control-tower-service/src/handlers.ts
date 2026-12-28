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
import {
  handleRestockConfirmed,
  handleRestockDelayed,
  handleRestockOrdered,
  handleRestockShipmentProblem,
  setRestockStatus,
} from './handleRestock.js';
import { prisma } from './lib/prisma.js';
import { findKnownOrder } from './lib/orders.js';
import { OrderStatus } from './generated/prisma/enums.js';

/** The statuses in happy flow order: schema.prisma declares them in this order, so keep it that way. */
const HAPPY_FLOW = Object.values(OrderStatus);

/** Handles one event. */
export type Handler = (event: EventEnvelope) => Promise<void>;

/**
 * Builds a handler that moves the order of the event to `status` (factory function),
 * and to `partner` when the next step is someone else's job,
 * so every status event is one line in the map below.
 * An event about an order the Control Tower doesn't know only logs a warning, see {@link findKnownOrder}.
 * A late event for an earlier step changes nothing; logEvent still saves it too.
 *
 * @param status - The status the order gets.
 * @param partner - The partner that has to act next. Without it, the responsible partner stays the same.
 */
function setStatus(status: OrderStatus, partner?: EventEnvelope['producer']): Handler {
  return async (event) => {
    const order = await findKnownOrder(event);
    if (!order) return;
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
 * Handler for an event that is only saved in the event log, such as print.completed (US-CT-05 AC2).
 * It changes no order, but still logs a warning when the Control Tower doesn't know the order (US-CT-05 AC4).
 */
const logOnly: Handler = async (event) => {
  await findKnownOrder(event);
};

/**
 * Handler for an event of the contract that the Control Tower only saves in the event log, without a warning.
 * Unlike {@link logOnly} it looks up no order, because these events can also be about a restock order.
 */
const saveOnly: Handler = async () => {};

/**
 * Picks the handler for the DHL leg of a shipment event (Strategy per leg): the leg to the customer changes
 * the customer order, the leg from Hong Kong to the Warehouse changes the restock order (US-CT-24).
 * A leg without a handler uses `fallback`, or is only saved in the event log (e.g. Warehouse → PRINTZ, returns).
 *
 * @param handlersPerLeg - What to do per TransportLeg of products/api-message-design.md.
 * @param fallback - What to do for the other legs.
 */
function byLeg(handlersPerLeg: Record<string, Handler>, fallback?: Handler): Handler {
  return async (event) => {
    await (handlersPerLeg[String(event.data.leg)] ?? fallback)?.(event);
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
  'print.completed': logOnly,
  'print.ready_to_ship': setStatus('READY_TO_SHIP', 'DHL'),
  // The Control Tower has no "picked up" status: once DHL has the parcel, it is on its way (products/api-message-design.md)
  'shipment.picked_up': byLeg({ PRINTZ_TO_CUSTOMER: setStatus('IN_TRANSIT'), SUPPLIER_TO_WAREHOUSE: setRestockStatus('IN_TRANSIT') }),
  'shipment.in_transit': byLeg({ PRINTZ_TO_CUSTOMER: setStatus('IN_TRANSIT'), SUPPLIER_TO_WAREHOUSE: setRestockStatus('IN_TRANSIT') }),
  'shipment.delivered': byLeg({ PRINTZ_TO_CUSTOMER: setStatus('DELIVERED'), SUPPLIER_TO_WAREHOUSE: setRestockStatus('DELIVERED') }),
  // Problem events add an exception to the order and keep its status
  'stock.out_of_stock': handleException,
  'print.delayed': handleException,
  'print.failed': handleException,
  // Problems on the restock leg belong to the restock order, every other leg to the customer order
  'shipment.delayed': byLeg({ SUPPLIER_TO_WAREHOUSE: handleRestockShipmentProblem }, handleException),
  'shipment.failed': byLeg({ SUPPLIER_TO_WAREHOUSE: handleRestockShipmentProblem }, handleException),
  // Return events follow the return of an order and keep its happy flow status
  'return.requested': handleReturnRequested,
  'return.resolved': handleReturnResolved,
  'return.received': handleReturnReceived,
  // Restock events follow a restock order of the Warehouse, not a customer order
  'restock.ordered': handleRestockOrdered,
  'restock.confirmed': handleRestockConfirmed,
  'restock.delayed': handleRestockDelayed,
  // Known events that change nothing in the Control Tower; without a line here they would log a warning (US-CT-42 AC2)
  'restock.dispatched': saveOnly,
  'restock.received': saveOnly,
  'transport.requested': saveOnly,
  'shipment.registered': saveOnly,
};

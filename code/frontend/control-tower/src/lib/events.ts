/**
 * Readable label per event type of an order (the message list of products/api-message-design.md).
 * Shipment labels stay neutral, because a shipment can also be the blanks going to PRINTZ.
 */
const EVENT_LABELS: Partial<Record<string, string>> = {
  'order.received': 'Order received',
  'stock.reserved': 'Stock reserved',
  'stock.out_of_stock': 'Out of stock',
  'print.requested': 'Sent to print',
  'print.started': 'Printing started',
  'print.completed': 'Printing completed',
  'print.ready_to_ship': 'Ready to ship',
  'print.delayed': 'Print delayed',
  'print.failed': 'Print failed',
  'transport.requested': 'Transport requested',
  'shipment.registered': 'Shipment registered',
  'shipment.picked_up': 'Shipment picked up',
  'shipment.in_transit': 'Shipment in transit',
  'shipment.delivered': 'Shipment delivered',
  'shipment.delayed': 'Shipment delayed',
  'shipment.failed': 'Shipment failed',
  'return.requested': 'Return requested',
  'return.received': 'Return received',
  'return.resolved': 'Return resolved'
};

/**
 * The readable label of an event type, for example "Printing started" for `print.started`.
 * A new event type without a label yet shows its code, so it is never hidden from the timeline.
 */
export const eventLabel = (eventType: string): string => EVENT_LABELS[eventType] ?? eventType;

/** The events of an order that report a problem: every one carries an ExceptionInfo (products/api-message-design.md). */
const EXCEPTION_EVENTS = new Set(['stock.out_of_stock', 'print.delayed', 'print.failed', 'shipment.delayed', 'shipment.failed']);

/** What an event is in the timeline: a problem, a step of a return, or any other event. */
export type EventKind = 'exception' | 'return' | 'event';

/** The kind of an event type, for example "exception" for `print.failed` and "return" for `return.requested`. */
export const eventKind = (eventType: string): EventKind => {
  if (EXCEPTION_EVENTS.has(eventType)) return 'exception';
  return eventType.startsWith('return.') ? 'return' : 'event';
};

import { PARTNER_NAMES, type Partner } from './partners.js';
import type { OrderEvent } from './types.js';

/**
 * Readable label per event type of an order (the message list of products/api-message-design.md).
 * Shipment labels stay neutral, because a shipment can also be the blanks going to PRINTZ.
 */
const EVENT_LABELS: Partial<Record<string, string>> = {
  'order.received': 'Order received',
  // Added by the Control Tower itself when the employee flags an order or removes the flag (US-CT-25)
  'order.flagged': 'Order flagged',
  'order.unflagged': 'Flag removed',
  'stock.reserved': 'Stock reserved',
  'stock.out_of_stock': 'Out of stock',
  'print.requested': 'Sent to print',
  'print.started': 'Printing started',
  'print.completed': 'Printing completed',
  'print.ready_to_ship': 'Ready to ship',
  'print.delayed': 'Print delayed',
  'print.failed': 'Print failed',
  'reprint.requested': 'Reprint requested',
  'transport.requested': 'Transport requested',
  'shipment.registered': 'Shipment registered',
  'shipment.picked_up': 'Shipment picked up',
  'shipment.in_transit': 'Shipment in transit',
  'shipment.delivered': 'Shipment delivered',
  'shipment.delayed': 'Shipment delayed',
  'shipment.failed': 'Shipment failed',
  'shipment.redelivery.requested': 'Re-delivery requested',
  'return.requested': 'Return requested',
  'return.received': 'Return received',
  'return.resolved': 'Return resolved'
};

/**
 * The readable label of an event, for example "Printing started" for `print.started`.
 * A priority change, sent by the Control Tower itself (US-CT-16 AC4), says which way it went.
 * A message to a partner says which partner got it (US-CT-32 AC3).
 * A new event type without a label yet shows its code, so it is never hidden from the timeline.
 */
export const eventLabel = ({ event_type, payload }: Pick<OrderEvent, 'event_type' | 'payload'>): string => {
  if (event_type === 'order.priority_changed') return payload.is_priority ? 'Marked as priority' : 'Priority removed';
  if (event_type === 'partner.message.sent') return `Message sent to ${PARTNER_NAMES[payload.recipient as Partner]}`;
  return EVENT_LABELS[event_type] ?? event_type;
};

/** The field with the text the employee typed, per event type that has one: the issue of a flag (US-CT-25) and a message to a partner (US-CT-32). */
const TYPED_TEXT_FIELDS: Partial<Record<string, string>> = {
  'order.flagged': 'issue',
  'partner.message.sent': 'body'
};

/** The text the employee typed for this event, see {@link TYPED_TEXT_FIELDS}; undefined for every other event. */
export const typedText = ({ event_type, payload }: Pick<OrderEvent, 'event_type' | 'payload'>): string | undefined => {
  const text = payload[TYPED_TEXT_FIELDS[event_type] ?? ''];
  return typeof text === 'string' ? text : undefined;
};

/** The events of an order that report an issue: every one carries an ExceptionInfo (products/api-message-design.md). */
const ISSUE_EVENTS = new Set(['stock.out_of_stock', 'print.delayed', 'print.failed', 'shipment.delayed', 'shipment.failed']);

/** What an event is in the timeline: an issue, a step of a return, or any other event. */
export type EventKind = 'issue' | 'return' | 'event';

/** The kind of an event type, for example "issue" for `print.failed` and "return" for `return.requested`. */
export const eventKind = (eventType: string): EventKind => {
  if (ISSUE_EVENTS.has(eventType)) return 'issue';
  return eventType.startsWith('return.') ? 'return' : 'event';
};

/**
 * Types of the messages in products/api-message-design.md.
 *
 * @module events
 */

/** The Partner enum in products/api-message-design.md: the services that send messages. */
export type Partner = 'WEBSHOP' | 'WAREHOUSE' | 'PRINTZ' | 'HK_EXPORT' | 'DHL' | 'CONTROL_TOWER';

/** Any value that can be sent as JSON. */
export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

/** The envelope around every message. Only `data` is different per event type. */
export type EventEnvelope = {
  event_id: string;
  event_type: string;
  event_version: number;
  /** ISO 8601 timestamp */
  occurred_at: string;
  /** The partner that sent the message */
  producer: Partner;
  /** The order (or restock order) the message is about */
  correlation_id: string;
  /** The event_id of the message that caused this one */
  causation_id?: string;
  /** Parsed from JSON, so it only holds JSON values */
  data: { [key: string]: JsonValue };
};

/** The parts of the `order.received` data the Control Tower uses. */
export type OrderReceived = {
  order_id: string;
  order_number: string;
  customer_type: 'B2B' | 'B2C';
  items: { order_item_id: string; sku: string }[];
  /** ISO 8601 timestamp, for example `2026-12-02T17:00:00Z` */
  promised_delivery_date: string;
};

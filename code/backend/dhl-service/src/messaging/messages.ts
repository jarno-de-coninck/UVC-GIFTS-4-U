/**
 * The messages DHL receives, following the API Message Design
 * (products/api-message-design.md).
 *
 * Every message has the same envelope; only `data` differs per event type.
 * These are types only: incoming messages are not validated yet, so a
 * handler trusts their shape (validation follows in CODE-DHL-09, #514).
 *
 * @module messaging/messages
 */
import type { ReferenceType, TransportLeg } from '../generated/prisma/client.js';
import type { Address } from '../shipments/address.js';

/** The envelope every message on `gifts4u.events` has. */
export type Envelope<EventType extends string, Data> = {
  event_id: string;
  event_type: EventType;
  event_version: number;
  /** ISO 8601 in UTC. */
  occurred_at: string;
  producer: string;
  correlation_id: string;
  causation_id?: string;
  data: Data;
};

/** The `data` of a `transport.requested` command. */
export type TransportRequestedData = {
  /** The same request never creates two shipments. */
  request_id: string;
  leg: TransportLeg;
  reference_type: ReferenceType;
  /** `order_id`, `restock_order_id` or `return_id`. */
  reference_id: string;
  /** Only for a return: the order the return belongs to. */
  order_id?: string;
  origin: Address;
  destination: Address;
  parcel: { weight_kg: number; volume_cm3: number };
  is_priority: boolean;
  /** ISO 8601 in UTC. */
  requested_pickup_date: string;
};

/** `transport.requested`, sent by the Warehouse, PRINTZ, HK Export and the Webshop. */
export type TransportRequestedEvent = Envelope<'transport.requested', TransportRequestedData>;

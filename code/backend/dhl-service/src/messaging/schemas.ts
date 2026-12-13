/**
 * Schemas of the messages DHL receives, following the API Message Design
 * (products/api-message-design.md).
 *
 * Every message has the same envelope; only `data` differs per event type.
 * A message is checked against its schema before anything is saved, so a
 * handler can trust the parsed result (US-DHL-01 AC4). Same approach as
 * hk-export-service and warehouse-service.
 *
 * @module messaging/schemas
 */
import { z } from 'zod';
import { ReferenceType, TransportLeg } from '../generated/prisma/client.js';
import { RoutingKey } from './topology.js';

const uuid = z.uuid();
/** ISO 8601, e.g. `2026-11-26T14:03:00Z`. */
const timestamp = z.iso.datetime({ offset: true });
const nonEmpty = z.string().min(1);

/** The shared Address object. */
export const Address = z.object({
  /** Street and house number. */
  street: nonEmpty,
  postal_code: nonEmpty,
  city: nonEmpty,
  /** 2-letter code, e.g. `NL`. */
  country: z.string().regex(/^[A-Z]{2}$/),
});

export type Address = z.infer<typeof Address>;

/** Size of the parcel; DHL needs both to estimate the vans (DHL-FR003). */
const Parcel = z.object({
  weight_kg: z.number().positive(),
  volume_cm3: z.number().positive(),
});

/** The reference type that belongs to each leg (API Message Design, `transport.requested`). */
export const REFERENCE_TYPE_OF_LEG: Record<TransportLeg, ReferenceType> = {
  SUPPLIER_TO_WAREHOUSE: 'RESTOCK_ORDER',
  WAREHOUSE_TO_PRINTZ: 'ORDER',
  PRINTZ_TO_CUSTOMER: 'ORDER',
  CUSTOMER_TO_WAREHOUSE: 'RETURN',
};

/** The services that may ask DHL for transport. */
const Requester = z.enum(['WAREHOUSE', 'PRINTZ', 'HK_EXPORT', 'WEBSHOP']);

export const TransportRequestedData = z
  .object({
    /** The same request never creates two shipments. */
    request_id: uuid,
    leg: z.enum(TransportLeg),
    reference_type: z.enum(ReferenceType),
    /** `order_id`, `restock_order_id` or `return_id`. */
    reference_id: uuid,
    /** Only for a return: the order the return belongs to. */
    order_id: uuid.optional(),
    origin: Address,
    destination: Address,
    parcel: Parcel,
    is_priority: z.boolean(),
    requested_pickup_date: timestamp,
  })
  .refine((data) => data.reference_type === REFERENCE_TYPE_OF_LEG[data.leg], {
    message: 'reference_type does not belong to this leg',
    path: ['reference_type'],
  })
  .refine((data) => data.reference_type !== 'RETURN' || data.order_id !== undefined, {
    message: 'order_id is required when reference_type is RETURN',
    path: ['order_id'],
  });

export type TransportRequestedData = z.infer<typeof TransportRequestedData>;

/** The envelope around `data`, with the event type and version fixed per message. */
const envelope = <EventType extends string, Data extends z.ZodType>(eventType: EventType, data: Data) =>
  z.object({
    event_id: uuid,
    event_type: z.literal(eventType),
    event_version: z.literal(1),
    occurred_at: timestamp,
    producer: Requester,
    correlation_id: uuid,
    causation_id: uuid.optional(),
    data,
  });

/** `transport.requested`, sent by the Warehouse, PRINTZ, HK Export and the Webshop. */
export const TransportRequestedEvent = envelope(RoutingKey.TRANSPORT_REQUESTED, TransportRequestedData);

export type TransportRequestedEvent = z.infer<typeof TransportRequestedEvent>;

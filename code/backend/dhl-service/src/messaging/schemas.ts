/**
 * Schemas of the messages DHL receives and publishes, following the API
 * Message Design (products/api-message-design.md).
 *
 * Every message has the same envelope; only `data` differs per event type.
 * A message is checked against its schema before anything is saved, so a
 * handler can trust the parsed result (US-DHL-01 AC4), and before DHL
 * publishes an event, so no other service gets an event that breaks the
 * contract. Same approach as hk-export-service and warehouse-service.
 *
 * @module messaging/schemas
 */
import { z } from 'zod';
import { ReferenceType, TransportLeg } from '../generated/prisma/client.js';
import { TRACKING_NUMBER_PATTERN } from '../shipments/trackingNumber.js';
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

/**
 * The envelope around `data`, with the event type and version fixed per
 * message. `producer` is the services that may send it.
 */
const envelope = <EventType extends string, Data extends z.ZodType, Producer extends z.ZodType>(
  eventType: EventType,
  data: Data,
  producer: Producer,
) =>
  z.object({
    event_id: uuid,
    event_type: z.literal(eventType),
    event_version: z.literal(1),
    occurred_at: timestamp,
    producer,
    correlation_id: uuid,
    causation_id: uuid.optional(),
    data,
  });

// Incoming

/** `transport.requested`, sent by the Warehouse, PRINTZ, HK Export and the Webshop. */
export const TransportRequestedEvent = envelope(RoutingKey.TRANSPORT_REQUESTED, TransportRequestedData, Requester);

export type TransportRequestedEvent = z.infer<typeof TransportRequestedEvent>;

// Outgoing

/** The fields every shipment event has (ShipmentBase); they link the tracking number to its order (US-DHL-02 AC3). */
export const ShipmentBase = z.object({
  shipment_id: uuid,
  tracking_number: z.string().regex(TRACKING_NUMBER_PATTERN),
  request_id: uuid,
  leg: z.enum(TransportLeg),
  reference_type: z.enum(ReferenceType),
  /** `order_id`, `restock_order_id` or `return_id`. */
  reference_id: uuid,
  is_redelivery: z.boolean(),
});

export type ShipmentBase = z.infer<typeof ShipmentBase>;

export const ShipmentRegisteredData = ShipmentBase.extend({
  expected_delivery_date: timestamp,
  van_type: nonEmpty,
  van_count: z.int().min(1),
});

/** `shipment.registered`: DHL created the shipment and its tracking number. */
export const ShipmentRegisteredEvent = envelope(RoutingKey.SHIPMENT_REGISTERED, ShipmentRegisteredData, z.literal('DHL'));

export type ShipmentRegisteredEvent = z.infer<typeof ShipmentRegisteredEvent>;

export const ShipmentPickedUpData = ShipmentBase.extend({
  picked_up_at: timestamp,
});

/** `shipment.picked_up`: the shipment was collected at the origin (US-DHL-04 AC1). */
export const ShipmentPickedUpEvent = envelope(RoutingKey.SHIPMENT_PICKED_UP, ShipmentPickedUpData, z.literal('DHL'));

export type ShipmentPickedUpEvent = z.infer<typeof ShipmentPickedUpEvent>;

export const ShipmentInTransitData = ShipmentBase.extend({
  /** Optional in the API Message Design; DHL does not track locations yet. */
  location: nonEmpty.optional(),
});

/** `shipment.in_transit`: the shipment is on its way (US-DHL-04 AC2). */
export const ShipmentInTransitEvent = envelope(RoutingKey.SHIPMENT_IN_TRANSIT, ShipmentInTransitData, z.literal('DHL'));

export type ShipmentInTransitEvent = z.infer<typeof ShipmentInTransitEvent>;

export const ShipmentDeliveredData = ShipmentBase.extend({
  delivered_at: timestamp,
});

/** `shipment.delivered`: the shipment arrived at its destination (US-DHL-04 AC3). */
export const ShipmentDeliveredEvent = envelope(RoutingKey.SHIPMENT_DELIVERED, ShipmentDeliveredData, z.literal('DHL'));

export type ShipmentDeliveredEvent = z.infer<typeof ShipmentDeliveredEvent>;

/** Any event DHL may publish; `event_type` picks the schema to check against. */
export const DhlEvent = z.discriminatedUnion('event_type', [
  ShipmentRegisteredEvent,
  ShipmentPickedUpEvent,
  ShipmentInTransitEvent,
  ShipmentDeliveredEvent,
]);

export type DhlEvent = z.infer<typeof DhlEvent>;

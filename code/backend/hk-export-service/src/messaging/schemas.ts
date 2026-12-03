/**
 * Schemas of the events HK publishes, following the API Message Design
 * (products/api-message-design.md).
 *
 * Every message has the same envelope; only `data` differs per event type.
 * The schemas are stricter than the shared types where the design fixes a
 * value for HK, e.g. `producer` is always `HK_EXPORT`.
 *
 * @module messaging/schemas
 */
import { z } from 'zod';
import { RoutingKey } from './topology.js';

const uuid = z.uuid();
/** ISO 8601 in UTC, e.g. `2026-11-26T14:03:00Z`. */
const timestamp = z.iso.datetime();
const nonEmpty = z.string().min(1);
const quantity = z.int().min(1);

export const ProblemDimension = z.enum(['QUANTITY', 'QUALITY', 'TIME']);

const Address = z.object({
  street: nonEmpty,
  postal_code: nonEmpty,
  city: nonEmpty,
  /** 2-letter code, e.g. `NL`. */
  country: z.string().regex(/^[A-Z]{2}$/),
});

const Parcel = z.object({
  weight_kg: z.number().positive(),
  volume_cm3: z.number().positive(),
});

/** ExceptionInfo for the only exception HK causes; a delay always has a revised date. */
const DispatchDelayException = z.object({
  exception_type: z.literal('DISPATCH_DELAY'),
  problem_dimension: ProblemDimension,
  reason: nonEmpty,
  revised_date: timestamp,
});

const RestockBase = z.object({
  restock_order_id: uuid,
  sku: nonEmpty,
});

export const RestockConfirmedData = RestockBase.extend({
  quantity_ordered: quantity,
  expected_delivery_date: timestamp,
});

export const RestockDispatchedData = RestockBase.extend({
  quantity_ordered: quantity,
  quantity_dispatched: quantity,
  is_partial: z.boolean(),
  dispatched_at: timestamp,
}).refine((data) => data.quantity_dispatched <= data.quantity_ordered, {
  message: 'quantity_dispatched can not be higher than quantity_ordered',
  path: ['quantity_dispatched'],
});

export const RestockDelayedData = RestockBase.extend({
  exception: DispatchDelayException,
});

/** HK only requests transport from the supplier to the warehouse, for a restock order. */
export const TransportRequestedData = z.object({
  request_id: uuid,
  leg: z.literal('SUPPLIER_TO_WAREHOUSE'),
  reference_type: z.literal('RESTOCK_ORDER'),
  reference_id: uuid,
  origin: Address,
  destination: Address,
  parcel: Parcel,
  is_priority: z.boolean(),
  requested_pickup_date: timestamp,
});

/** The envelope around `data`, with the event type and version fixed per event. */
const envelope = <EventType extends string, Data extends z.ZodType>(eventType: EventType, data: Data) =>
  z.object({
    event_id: uuid,
    event_type: z.literal(eventType),
    event_version: z.literal(1),
    occurred_at: timestamp,
    producer: z.literal('HK_EXPORT'),
    /** The restock_order_id the message is about. */
    correlation_id: uuid,
    causation_id: uuid.optional(),
    data,
  });

const correlationMismatch = { message: 'correlation_id must be the restock_order_id of the message', path: ['correlation_id'] };

export const RestockConfirmedEvent = envelope(RoutingKey.RESTOCK_CONFIRMED, RestockConfirmedData).refine(
  (event) => event.correlation_id === event.data.restock_order_id,
  correlationMismatch,
);

export const RestockDispatchedEvent = envelope(RoutingKey.RESTOCK_DISPATCHED, RestockDispatchedData).refine(
  (event) => event.correlation_id === event.data.restock_order_id,
  correlationMismatch,
);

export const RestockDelayedEvent = envelope(RoutingKey.RESTOCK_DELAYED, RestockDelayedData).refine(
  (event) => event.correlation_id === event.data.restock_order_id,
  correlationMismatch,
);

export const TransportRequestedEvent = envelope(RoutingKey.TRANSPORT_REQUESTED, TransportRequestedData).refine(
  (event) => event.correlation_id === event.data.reference_id,
  correlationMismatch,
);

/** Any event HK may publish; `event_type` picks the schema to check against. */
export const HkEvent = z.discriminatedUnion('event_type', [
  RestockConfirmedEvent,
  RestockDispatchedEvent,
  RestockDelayedEvent,
  TransportRequestedEvent,
]);

export type HkEvent = z.infer<typeof HkEvent>;

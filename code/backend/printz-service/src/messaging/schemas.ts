/**
 * Schemas of the events PRINTZ publishes, following the API Message Design
 * (products/api-message-design.md).
 *
 * Every message has the same envelope; only `data` differs per event type.
 * The schemas are stricter than the shared types where the design fixes a
 * value for PRINTZ, e.g. PRINTZ's events always have `producer` `PRINTZ` and
 * a print failure is always a `QUALITY` problem.
 *
 * @module messaging/schemas
 */
import { z } from 'zod';
import { RoutingKey } from './topology.js';

const uuid = z.uuid();
/** ISO 8601 in UTC, e.g. `2026-12-16T10:00:00Z`. */
const timestamp = z.iso.datetime();
const nonEmpty = z.string().min(1);

export const Address = z.object({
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

/** ExceptionInfo of a machine breakdown: always a delay, so it has the new ready date. */
const MachineBreakdownException = z.object({
  exception_type: z.literal('MACHINE_BREAKDOWN'),
  problem_dimension: z.literal('TIME'),
  reason: nonEmpty,
  revised_date: timestamp,
});

/** ExceptionInfo of a failed print: the job goes back to the queue, so there is no new date. */
const PrintFailedException = z.object({
  exception_type: z.literal('PRINT_FAILED'),
  problem_dimension: z.literal('QUALITY'),
  reason: nonEmpty,
  revised_date: timestamp.optional(),
});

/** The fields every print event has (PrintJobBase). */
const PrintJobBase = z.object({
  print_job_id: uuid,
  order_id: uuid,
  is_reprint: z.boolean(),
});

export const PrintStartedData = PrintJobBase.extend({
  expected_ready_date: timestamp,
});

export const PrintCompletedData = PrintJobBase.extend({
  quantity_printed: z.int().min(1),
});

export const PrintReadyToShipData = PrintJobBase.extend({
  parcel: Parcel,
  ready_at: timestamp,
});

export const PrintDelayedData = PrintJobBase.extend({
  exception: MachineBreakdownException,
});

export const PrintFailedData = PrintJobBase.extend({
  exception: PrintFailedException,
});

/** PRINTZ only requests transport from PRINTZ to the customer, for an order. */
export const TransportRequestedData = z.object({
  request_id: uuid,
  leg: z.literal('PRINTZ_TO_CUSTOMER'),
  reference_type: z.literal('ORDER'),
  /** The order_id. */
  reference_id: uuid,
  origin: Address,
  destination: Address,
  parcel: Parcel,
  is_priority: z.boolean(),
  requested_pickup_date: timestamp,
});

/** The envelope around `data`, with the event type, version and producer fixed per event. */
const envelope = <EventType extends string, Data extends z.ZodType>(eventType: EventType, data: Data) =>
  z.object({
    event_id: uuid,
    event_type: z.literal(eventType),
    event_version: z.literal(1),
    occurred_at: timestamp,
    producer: z.literal('PRINTZ'),
    /** The order_id the message is about, so the Control Tower can follow the order. */
    correlation_id: uuid,
    causation_id: uuid.optional(),
    data,
  });

const correlationMismatch = { message: 'correlation_id must be the order_id of the message', path: ['correlation_id'] };

export const PrintStartedEvent = envelope(RoutingKey.PRINT_STARTED, PrintStartedData).refine(
  (event) => event.correlation_id === event.data.order_id,
  correlationMismatch,
);

export const PrintCompletedEvent = envelope(RoutingKey.PRINT_COMPLETED, PrintCompletedData).refine(
  (event) => event.correlation_id === event.data.order_id,
  correlationMismatch,
);

export const PrintReadyToShipEvent = envelope(RoutingKey.PRINT_READY_TO_SHIP, PrintReadyToShipData).refine(
  (event) => event.correlation_id === event.data.order_id,
  correlationMismatch,
);

export const PrintDelayedEvent = envelope(RoutingKey.PRINT_DELAYED, PrintDelayedData).refine(
  (event) => event.correlation_id === event.data.order_id,
  correlationMismatch,
);

export const PrintFailedEvent = envelope(RoutingKey.PRINT_FAILED, PrintFailedData).refine(
  (event) => event.correlation_id === event.data.order_id,
  correlationMismatch,
);

export const TransportRequestedEvent = envelope(RoutingKey.TRANSPORT_REQUESTED, TransportRequestedData).refine(
  (event) => event.correlation_id === event.data.reference_id,
  correlationMismatch,
);

/** Any event PRINTZ may publish; `event_type` picks the schema to check against. */
export const PrintzEvent = z.discriminatedUnion('event_type', [
  PrintStartedEvent,
  PrintCompletedEvent,
  PrintReadyToShipEvent,
  PrintDelayedEvent,
  PrintFailedEvent,
  TransportRequestedEvent,
]);

export type PrintzEvent = z.infer<typeof PrintzEvent>;

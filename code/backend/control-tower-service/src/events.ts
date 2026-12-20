/**
 * Zod schemas for the messages in products/api-message-design.md.
 * The TypeScript types are inferred from them, so schema and type can't drift apart.
 *
 * @module events
 */
import { z } from 'zod';
import { ExceptionType, ReturnReason, ReturnResolution } from './generated/prisma/enums.js';

/** The envelope around every message. `data` is checked per event type in handlers.ts. */
export const envelopeSchema = z.object({
  event_id: z.uuid(),
  event_type: z.string().min(1),
  event_version: z.int().min(1),
  /** ISO 8601 timestamp */
  occurred_at: z.iso.datetime(),
  /** The Partner enum: the service that sent the message */
  producer: z.enum(['WEBSHOP', 'WAREHOUSE', 'PRINTZ', 'DHL', 'HK_EXPORT', 'CONTROL_TOWER']),
  /** The order (or restock order) the message is about */
  correlation_id: z.uuid(),
  /** The event_id of the message that caused this one */
  causation_id: z.uuid().optional(),
  /** Only JSON values, so it can be saved as Prisma Json without a cast */
  data: z.record(z.string(), z.json()),
});
export type EventEnvelope = z.infer<typeof envelopeSchema>;

/** The parts of the `order.received` data the Control Tower uses. Other fields are allowed and ignored. */
export const orderReceivedSchema = z.object({
  order_id: z.uuid(),
  order_number: z.string().min(1),
  customer_type: z.enum(['B2B', 'B2C']),
  is_priority: z.boolean(),
  items: z.array(z.object({ order_item_id: z.uuid(), sku: z.string().min(1), quantity: z.int().min(1) })).min(1),
  /** ISO 8601 timestamp, for example `2026-12-02T17:00:00Z` */
  promised_delivery_date: z.iso.datetime(),
  /** When the customer placed the order */
  placed_at: z.iso.datetime(),
});
export type OrderReceived = z.infer<typeof orderReceivedSchema>;

/** The parts of the `stock.level_changed` data the Control Tower uses. Other fields are allowed and ignored. */
export const stockLevelChangedSchema = z.object({
  sku: z.string().min(1),
  product_name: z.string().min(1),
  quantity_available: z.int(),
  reorder_point: z.int().min(0),
});
export type StockLevelChanged = z.infer<typeof stockLevelChangedSchema>;

/** The parts of the `restock.ordered` data the Control Tower uses: RestockBase and the quantity. Other fields are allowed and ignored. */
export const restockOrderedSchema = z.object({
  restock_order_id: z.uuid(),
  sku: z.string().min(1),
  quantity_ordered: z.int().min(1),
});

/**
 * The parts of the `restock.confirmed` data the Control Tower uses: the same fields as restock.ordered,
 * so a confirmation that arrives first can still save the restock order, and the expected delivery date.
 */
export const restockConfirmedSchema = restockOrderedSchema.extend({
  /** ISO 8601 timestamp, for example `2026-12-24T12:00:00Z` */
  expected_delivery_date: z.iso.datetime(),
});

/** The parts of a problem event the Control Tower uses: its ExceptionInfo (products/api-message-design.md). */
export const exceptionEventSchema = z.object({
  /** The SKU that is short: only stock.out_of_stock sends it */
  sku: z.string().min(1).optional(),
  exception: z.object({
    // The Prisma enum, so the message and the database accept the same exception types
    exception_type: z.enum(ExceptionType),
    problem_dimension: z.enum(['QUANTITY', 'QUALITY', 'TIME']),
    reason: z.string().min(1),
    /** ISO 8601 timestamp: the new ready or delivery date of a delay */
    revised_date: z.iso.datetime().optional(),
  }),
});
export type ExceptionEvent = z.infer<typeof exceptionEventSchema>;

/**
 * The parts of the `restock.delayed` data the Control Tower uses: the restock order id of RestockBase and the exception.
 * A dispatch delay always has a revised_date (products/api-message-design.md), so here it is required.
 */
export const restockDelayedSchema = z.object({
  restock_order_id: z.uuid(),
  exception: exceptionEventSchema.shape.exception.extend({ revised_date: z.iso.datetime() }),
});

/** The parts of the `return.requested` data the Control Tower uses. Other fields are allowed and ignored. */
export const returnRequestedSchema = z.object({
  return_id: z.uuid(),
  // The Prisma enum, so the message and the database accept the same return reasons
  reason: z.enum(ReturnReason),
});

/** The parts of the data of every DHL `shipment.*` event (ShipmentBase) that say which parcel it is about. */
export const shipmentSchema = z.object({
  leg: z.string(),
  tracking_number: z.string().min(1),
});

/** The parts of the `return.resolved` data the Control Tower uses so far. Other fields are allowed and ignored. */
export const returnResolvedSchema = z.object({
  return_id: z.uuid(),
  // The Prisma enum, so the message and the database accept the same outcomes
  resolution: z.enum(ReturnResolution),
});

/** The parts of the `return.received` data the Control Tower uses so far. Other fields are allowed and ignored. */
export const returnReceivedSchema = z.object({
  return_id: z.uuid(),
});

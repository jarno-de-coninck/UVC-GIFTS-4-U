/**
 * Schemas of the messages PRINTZ receives, following the API Message Design
 * (products/api-message-design.md) and the warehouse's own schema of
 * `print.requested`.
 *
 * Every message has the same envelope; only `data` differs per event type.
 *
 * @module messaging/incomingSchemas
 */
import { z } from 'zod';
import { SKU_DIMENSIONS } from '../printJobs/skuDimensions.js';
import { Address } from './schemas.js';
import { RoutingKey } from './topology.js';

const uuid = z.uuid();
/** ISO 8601 in UTC, e.g. `2026-12-02T10:00:00Z`. */
const timestamp = z.iso.datetime();
const nonEmpty = z.string().min(1);

/** What has to be printed on one order line: a text, or a photo or logo behind `asset_url`. */
const Personalisation = z
  .object({
    type: z.enum(['PHOTO', 'TEXT', 'LOGO']),
    text: nonEmpty.optional(),
    asset_url: nonEmpty.optional(),
  })
  .refine((p) => p.type !== 'TEXT' || p.text !== undefined, {
    message: 'text is required when personalisation type is TEXT',
    path: ['text'],
  })
  .refine((p) => (p.type !== 'PHOTO' && p.type !== 'LOGO') || p.asset_url !== undefined, {
    message: 'asset_url is required when personalisation type is PHOTO or LOGO',
    path: ['asset_url'],
  });

/**
 * A SKU of the fixed list (products/api-message-design.md#skus). An unknown
 * SKU is refused here, so a job never gets stuck after printing because
 * PRINTZ knows no weight and volume for its parcel.
 */
const Sku = nonEmpty.refine((sku) => Object.hasOwn(SKU_DIMENSIONS, sku), {
  message: 'sku must be one of the fixed SKUs',
});

/**
 * One order line to print. In the API Message Design `personalisation` is
 * optional (empty for a blank product), but PRINTZ can not print an item
 * without it, so here it is required (US-PZ-01 AC2).
 */
const OrderLine = z.object({
  order_item_id: uuid,
  sku: Sku,
  quantity: z.int().min(1),
  personalisation: Personalisation,
});

export const PrintRequestedData = z
  .object({
    print_job_id: uuid,
    order_id: uuid,
    order_number: nonEmpty,
    is_priority: z.boolean(),
    is_reprint: z.boolean(),
    /** The Control Tower action that asked for the reprint. */
    action_id: uuid.optional(),
    items: z.array(OrderLine).min(1),
    /** The customer's address, for the transport from PRINTZ to the customer later. */
    ship_to: Address,
    required_ready_date: timestamp,
  })
  .refine((data) => !data.is_reprint || data.action_id !== undefined, {
    message: 'action_id is required when is_reprint is true',
    path: ['action_id'],
  });

/** A print order from the warehouse, also for a reprint; the correlation_id is the order it belongs to. */
export const PrintRequestedEvent = z
  .object({
    event_id: uuid,
    event_type: z.literal(RoutingKey.PRINT_REQUESTED),
    event_version: z.literal(1),
    occurred_at: timestamp,
    producer: z.literal('WAREHOUSE'),
    correlation_id: uuid,
    causation_id: uuid.optional(),
    data: PrintRequestedData,
  })
  .refine((event) => event.correlation_id === event.data.order_id, {
    message: 'correlation_id must be the order_id of the message',
    path: ['correlation_id'],
  });

export type PrintRequestedEvent = z.infer<typeof PrintRequestedEvent>;

/** The four legs DHL drives (TransportLeg in the API Message Design). */
const TransportLeg = z.enum(['SUPPLIER_TO_WAREHOUSE', 'WAREHOUSE_TO_PRINTZ', 'PRINTZ_TO_CUSTOMER', 'CUSTOMER_TO_WAREHOUSE']);

/** The fields every shipment event has (ShipmentBase): they say which transport request and which order it is about. */
const ShipmentBase = z.object({
  shipment_id: uuid,
  tracking_number: nonEmpty,
  request_id: uuid,
  leg: TransportLeg,
  reference_type: z.enum(['ORDER', 'RESTOCK_ORDER', 'RETURN']),
  /** `order_id`, `restock_order_id` or `return_id`, depending on `reference_type`. */
  reference_id: uuid,
  is_redelivery: z.boolean(),
});

export const ShipmentDeliveredData = ShipmentBase.extend({
  delivered_at: timestamp,
});

/**
 * DHL delivered a shipment. PRINTZ receives every delivery, because they share
 * one routing key, but only acts on leg `WAREHOUSE_TO_PRINTZ`: the blanks of an order arrived.
 */
export const ShipmentDeliveredEvent = z.object({
  event_id: uuid,
  event_type: z.literal(RoutingKey.SHIPMENT_DELIVERED),
  event_version: z.literal(1),
  occurred_at: timestamp,
  producer: z.literal('DHL'),
  correlation_id: uuid,
  causation_id: uuid.optional(),
  data: ShipmentDeliveredData,
});

export type ShipmentDeliveredEvent = z.infer<typeof ShipmentDeliveredEvent>;

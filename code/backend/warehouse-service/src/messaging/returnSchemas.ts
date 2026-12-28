import { z } from 'zod';
import { RoutingKey } from './topology.js';

const uuid = z.uuid();
const timestamp = z.iso.datetime({ offset: true });
const nonEmpty = z.string().min(1);
const positiveInt = z.int().min(1);

export const ReturnResolvedEvent = z.object({
  event_id: uuid,
  event_type: z.literal(RoutingKey.RETURN_RESOLVED),
  event_version: z.literal(1),
  occurred_at: timestamp,
  producer: z.literal('WEBSHOP'),
  correlation_id: uuid,
  causation_id: uuid.optional(),
  data: z.object({
    return_id: uuid,
    order_id: uuid,
    order_item_id: uuid,
    sku: nonEmpty,
    quantity: positiveInt,
    reason: z.enum(['WRONG_PRODUCT', 'WRONG_PRINT', 'DAMAGED', 'OTHER']),
    resolution: z.enum(['REPRINT', 'REPLACEMENT', 'REFUND', 'REJECTED']),
    requires_physical_return: z.boolean(),
  }),
});

export type ReturnResolvedEvent = z.infer<typeof ReturnResolvedEvent>;

export const ReturnShipmentDeliveredEvent = z.object({
  event_id: uuid,
  event_type: z.literal(RoutingKey.SHIPMENT_DELIVERED),
  event_version: z.literal(1),
  occurred_at: timestamp,
  producer: z.literal('DHL'),
  correlation_id: uuid,
  causation_id: uuid.optional(),
  data: z.object({
    shipment_id: uuid,
    tracking_number: nonEmpty,
    leg: z.enum([
      'SUPPLIER_TO_WAREHOUSE',
      'WAREHOUSE_TO_PRINTZ',
      'PRINTZ_TO_CUSTOMER',
      'CUSTOMER_TO_WAREHOUSE',
    ]),
    reference_type: z.enum(['ORDER', 'RESTOCK_ORDER', 'RETURN']),
    reference_id: uuid,
    order_id: uuid.optional(),
    delivered_at: timestamp,
  }),
});

export type ReturnShipmentDeliveredEvent = z.infer<typeof ReturnShipmentDeliveredEvent>;

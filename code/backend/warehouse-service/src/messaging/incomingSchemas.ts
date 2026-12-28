import { z } from 'zod';
import { RoutingKey } from './topology.js';

const uuid = z.uuid();
const timestamp = z.iso.datetime({ offset: true });
const nonEmpty = z.string().min(1);
const positiveInt = z.int().min(1);

const AddressSchema = z.object({
  street: nonEmpty,
  postal_code: nonEmpty,
  city: nonEmpty,
  country: z.string().regex(/^[A-Z]{2}$/),
});

const PersonalisationSchema = z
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

export const OrderLineSchema = z.object({
  order_item_id: uuid,
  sku: nonEmpty,
  quantity: positiveInt,
  personalisation: PersonalisationSchema.optional(),
});

export const OrderReceivedData = z.object({
  order_id: uuid,
  order_number: nonEmpty,
  is_priority: z.boolean(),
  items: z.array(OrderLineSchema).min(1),
  delivery_address: AddressSchema,
  promised_delivery_date: timestamp,
});

export const OrderReceivedEvent = z
  .object({
    event_id: uuid,
    event_type: z.literal(RoutingKey.ORDER_RECEIVED),
    event_version: z.literal(1),
    occurred_at: timestamp,
    producer: z.literal('WEBSHOP'),
    correlation_id: uuid,
    causation_id: uuid.optional(),
    data: OrderReceivedData,
  })
  .refine((e) => e.correlation_id === e.data.order_id, {
    message: 'correlation_id must match order_id',
    path: ['correlation_id'],
  });

export type OrderReceivedEvent = z.infer<typeof OrderReceivedEvent>;

const RestockBaseData = z.object({
  restock_order_id: uuid,
  sku: nonEmpty,
});

export const RestockConfirmedEvent = z.object({
  event_id: uuid,
  event_type: z.literal(RoutingKey.RESTOCK_CONFIRMED),
  event_version: z.literal(1),
  occurred_at: timestamp,
  producer: z.literal('HK_EXPORT'),
  correlation_id: uuid,
  causation_id: uuid.optional(),
  data: RestockBaseData.extend({
    quantity_ordered: positiveInt,
    expected_delivery_date: timestamp,
  }),
});

export type RestockConfirmedEvent = z.infer<typeof RestockConfirmedEvent>;

export const RestockDispatchedEvent = z.object({
  event_id: uuid,
  event_type: z.literal(RoutingKey.RESTOCK_DISPATCHED),
  event_version: z.literal(1),
  occurred_at: timestamp,
  producer: z.literal('HK_EXPORT'),
  correlation_id: uuid,
  causation_id: uuid.optional(),
  data: RestockBaseData.extend({
    quantity_ordered: positiveInt,
    quantity_dispatched: positiveInt,
    is_partial: z.boolean(),
    dispatched_at: timestamp,
  }),
});

export type RestockDispatchedEvent = z.infer<typeof RestockDispatchedEvent>;

export const RestockDelayedEvent = z.object({
  event_id: uuid,
  event_type: z.literal(RoutingKey.RESTOCK_DELAYED),
  event_version: z.literal(1),
  occurred_at: timestamp,
  producer: z.literal('HK_EXPORT'),
  correlation_id: uuid,
  causation_id: uuid.optional(),
  data: RestockBaseData.extend({
    exception: z.object({
      exception_type: nonEmpty,
      problem_dimension: z.enum(['QUANTITY', 'QUALITY', 'TIME']),
      reason: nonEmpty,
      revised_date: timestamp.optional(),
    }),
  }),
});

export type RestockDelayedEvent = z.infer<typeof RestockDelayedEvent>;

export const IncomingRestockEvent = z.discriminatedUnion('event_type', [
  RestockConfirmedEvent,
  RestockDispatchedEvent,
  RestockDelayedEvent,
]);

export type IncomingRestockEvent = z.infer<typeof IncomingRestockEvent>;

export const ShipmentDeliveredEvent = z.object({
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
    request_id: uuid,
    leg: z.enum([
      'SUPPLIER_TO_WAREHOUSE',
      'WAREHOUSE_TO_PRINTZ',
      'PRINTZ_TO_CUSTOMER',
      'CUSTOMER_TO_WAREHOUSE',
    ]),
    reference_type: z.enum(['ORDER', 'RESTOCK_ORDER', 'RETURN']),
    reference_id: uuid,
    is_redelivery: z.boolean(),
    delivered_at: timestamp,
  }),
});

export type ShipmentDeliveredEvent = z.infer<typeof ShipmentDeliveredEvent>;

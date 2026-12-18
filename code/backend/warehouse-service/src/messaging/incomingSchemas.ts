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

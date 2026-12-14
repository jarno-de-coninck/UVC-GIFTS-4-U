import { z } from 'zod';
import { RoutingKey } from './topology.js';

const uuid = z.uuid();
const timestamp = z.iso.datetime();
const nonEmpty = z.string().min(1);
const positiveInt = z.int().min(1);

export const OrderLineSchema = z.object({
  order_item_id: uuid,
  sku: nonEmpty,
  quantity: positiveInt,
});

export const OrderReceivedData = z.object({
  order_id: uuid,
  is_priority: z.boolean(),
  items: z.array(OrderLineSchema).min(1),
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

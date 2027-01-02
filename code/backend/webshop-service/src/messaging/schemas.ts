/**
 * zod schemas of the events the webshop receives and publishes (the shared event contract in
 * products/api-message-design.md). The TypeScript types are inferred from them,
 * so schema and type can't drift apart.
 *
 * Keep in sync with `StockLevelChangedEvent` in the warehouse-service: every service keeps its own
 * copy of the contract, so services stay independent and don't share code.
 *
 * @module messaging/schemas
 */
import { z } from 'zod';
import { RoutingKey } from './topology.js';

const uuid = z.uuid();
const nonEmpty = z.string().min(1);
const nonNegInt = z.int().min(0);

/** The `data` of `stock.level_changed`: sent by the warehouse after every stock change. */
export const StockLevelChangedData = z
  .object({
    sku: nonEmpty,
    product_name: nonEmpty,
    quantity_on_hand: nonNegInt,
    quantity_reserved: nonNegInt,
    quantity_available: nonNegInt,
    reorder_point: nonNegInt,
    physical_store_stock: nonNegInt,
    quantity_delta: z.int(),
  })
  .refine((d) => d.quantity_available === d.quantity_on_hand - d.quantity_reserved, {
    message: 'quantity_available must equal quantity_on_hand minus quantity_reserved',
    path: ['quantity_available'],
  });

/** `stock.level_changed`: the envelope around {@link StockLevelChangedData}, always sent by the warehouse. */
export const StockLevelChangedEvent = z.object({
  event_id: uuid,
  event_type: z.literal(RoutingKey.STOCK_LEVEL_CHANGED),
  event_version: z.literal(1),
  occurred_at: z.iso.datetime(),
  producer: z.literal('WAREHOUSE'),
  correlation_id: uuid,
  causation_id: uuid.optional(),
  data: StockLevelChangedData,
});

export type StockLevelChangedEvent = z.infer<typeof StockLevelChangedEvent>;

/** `Personalisation`: a `TEXT` needs its text, a `PHOTO` or `LOGO` the `asset_url` of the upload. */
const Personalisation = z
  .object({ type: z.enum(['PHOTO', 'TEXT', 'LOGO']), text: nonEmpty.optional(), asset_url: nonEmpty.optional() })
  .refine((p) => (p.type === 'TEXT' ? p.text : p.asset_url) !== undefined, {
    message: 'TEXT needs text, PHOTO and LOGO need asset_url',
  });

/** The `data` of `order.received`: a paid order with its items and delivery address. */
export const OrderReceivedData = z
  .object({
    order_id: uuid,
    order_number: nonEmpty,
    customer_id: uuid,
    customer_type: z.enum(['B2B', 'B2C']),
    company_name: nonEmpty.optional(),
    is_priority: z.boolean(),
    items: z
      .array(
        z.object({
          order_item_id: uuid,
          sku: nonEmpty,
          quantity: z.int().min(1),
          personalisation: Personalisation.optional(),
        }),
      )
      .min(1),
    delivery_address: z.object({
      street: nonEmpty,
      postal_code: nonEmpty,
      city: nonEmpty,
      country: z.string().regex(/^[A-Z]{2}$/),
    }),
    promised_delivery_date: z.iso.datetime(),
    placed_at: z.iso.datetime(),
  })
  .refine((d) => d.customer_type !== 'B2B' || d.company_name !== undefined, {
    message: 'company_name is required for B2B',
    path: ['company_name'],
  })
  .refine((d) => d.is_priority === (d.customer_type === 'B2B'), {
    message: 'is_priority is true for B2B and false for B2C',
    path: ['is_priority'],
  });

export type OrderReceivedData = z.infer<typeof OrderReceivedData>;

/** `order.received`: the envelope around {@link OrderReceivedData}, sent by the webshop. */
export const OrderReceivedEvent = z
  .object({
    event_id: uuid,
    event_type: z.literal(RoutingKey.ORDER_RECEIVED),
    event_version: z.literal(1),
    occurred_at: z.iso.datetime(),
    producer: z.literal('WEBSHOP'),
    correlation_id: uuid,
    data: OrderReceivedData,
  })
  .refine((e) => e.correlation_id === e.data.order_id, {
    message: 'correlation_id must be the order_id',
    path: ['correlation_id'],
  });

export type OrderReceivedEvent = z.infer<typeof OrderReceivedEvent>;

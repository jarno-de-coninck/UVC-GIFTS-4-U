/**
 * zod schemas of the events the webshop receives (the shared event contract in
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

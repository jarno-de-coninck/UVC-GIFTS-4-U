import { z } from 'zod';
import { RoutingKey } from './topology.js';

const uuid = z.uuid();
const timestamp = z.iso.datetime();
const nonEmpty = z.string().min(1);
const positiveInt = z.int().min(1);
const nonNegInt = z.int().min(0);

const Address = z.object({
  street: nonEmpty,
  postal_code: nonEmpty,
  city: nonEmpty,
  country: z.string().regex(/^[A-Z]{2}$/),
});

const Parcel = z.object({
  weight_kg: z.number().positive(),
  volume_cm3: z.number().positive(),
});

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

const OrderLine = z.object({
  order_item_id: uuid,
  sku: nonEmpty,
  quantity: positiveInt,
  personalisation: Personalisation.optional(),
});

const ReservedLine = z.object({
  reservation_id: uuid,
  sku: nonEmpty,
  quantity: positiveInt,
});

const OutOfStockException = z.object({
  exception_type: z.literal('OUT_OF_STOCK'),
  problem_dimension: z.literal('QUANTITY'),
  reason: nonEmpty,
  revised_date: timestamp.optional(),
});

const RestockBase = z.object({
  restock_order_id: uuid,
  sku: nonEmpty,
});

export const RestockTrigger = z.enum(['AUTOMATIC', 'MANUAL']);

export const StockReservedData = z.object({
  order_id: uuid,
  is_priority: z.boolean(),
  items: z.array(ReservedLine).min(1),
});

export const StockOutOfStockData = z.object({
  order_id: uuid,
  sku: nonEmpty,
  quantity_requested: positiveInt,
  quantity_available: nonNegInt,
  restock_order_id: uuid.optional(),
  exception: OutOfStockException,
});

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

export const RestockOrderedData = RestockBase.extend({
  quantity_ordered: positiveInt,
  trigger_type: RestockTrigger,
  requested_delivery_date: timestamp,
  action_id: uuid.optional(),
}).refine((d) => d.trigger_type !== 'MANUAL' || d.action_id !== undefined, {
  message: 'action_id is required when trigger_type is MANUAL',
  path: ['action_id'],
});

export const RestockReceivedData = RestockBase.extend({
  quantity_received: positiveInt,
  is_complete: z.boolean(),
});

export const ReturnReceivedData = z.object({
  return_id: uuid,
  order_id: uuid,
  sku: nonEmpty,
  quantity: positiveInt,
  restocked: z.boolean(),
});

export const PrintRequestedData = z
  .object({
    print_job_id: uuid,
    order_id: uuid,
    order_number: nonEmpty,
    is_priority: z.boolean(),
    is_reprint: z.boolean(),
    action_id: uuid.optional(),
    items: z.array(OrderLine).min(1),
    ship_to: Address,
    required_ready_date: timestamp,
  })
  .refine((d) => !d.is_reprint || d.action_id !== undefined, {
    message: 'action_id is required when is_reprint is true',
    path: ['action_id'],
  });

export const TransportRequestedData = z.object({
  request_id: uuid,
  leg: z.literal('WAREHOUSE_TO_PRINTZ'),
  reference_type: z.literal('ORDER'),
  reference_id: uuid,
  origin: Address,
  destination: Address,
  parcel: Parcel,
  is_priority: z.boolean(),
  requested_pickup_date: timestamp,
});

const envelope = <EventType extends string, Data extends z.ZodType>(
  eventType: EventType,
  data: Data,
) =>
  z.object({
    event_id: uuid,
    event_type: z.literal(eventType),
    event_version: z.literal(1),
    occurred_at: timestamp,
    producer: z.literal('WAREHOUSE'),
    correlation_id: uuid,
    causation_id: uuid.optional(),
    data,
  });

const orderCorrelationError = {
  message: 'correlation_id must match order_id',
  path: ['correlation_id'],
};

const restockCorrelationError = {
  message: 'correlation_id must match restock_order_id',
  path: ['correlation_id'],
};

export const StockReservedEvent = envelope(RoutingKey.STOCK_RESERVED, StockReservedData).refine(
  (e) => e.correlation_id === e.data.order_id,
  orderCorrelationError,
);

export const StockOutOfStockEvent = envelope(
  RoutingKey.STOCK_OUT_OF_STOCK,
  StockOutOfStockData,
).refine((e) => e.correlation_id === e.data.order_id, orderCorrelationError);

export const StockLevelChangedEvent = envelope(
  RoutingKey.STOCK_LEVEL_CHANGED,
  StockLevelChangedData,
);

export const RestockOrderedEvent = envelope(RoutingKey.RESTOCK_ORDERED, RestockOrderedData).refine(
  (e) => e.correlation_id === e.data.restock_order_id,
  restockCorrelationError,
);

export const RestockReceivedEvent = envelope(
  RoutingKey.RESTOCK_RECEIVED,
  RestockReceivedData,
).refine((e) => e.correlation_id === e.data.restock_order_id, restockCorrelationError);

export const ReturnReceivedEvent = envelope(RoutingKey.RETURN_RECEIVED, ReturnReceivedData).refine(
  (e) => e.correlation_id === e.data.order_id,
  orderCorrelationError,
);

export const PrintRequestedEvent = envelope(RoutingKey.PRINT_REQUESTED, PrintRequestedData).refine(
  (e) => e.correlation_id === e.data.order_id,
  orderCorrelationError,
);

export const TransportRequestedEvent = envelope(
  RoutingKey.TRANSPORT_REQUESTED,
  TransportRequestedData,
).refine((e) => e.correlation_id === e.data.reference_id, {
  message: 'correlation_id must match reference_id',
  path: ['correlation_id'],
});

export const WarehouseEvent = z.discriminatedUnion('event_type', [
  StockReservedEvent,
  StockOutOfStockEvent,
  StockLevelChangedEvent,
  RestockOrderedEvent,
  RestockReceivedEvent,
  ReturnReceivedEvent,
  PrintRequestedEvent,
  TransportRequestedEvent,
]);

export type WarehouseEvent = z.infer<typeof WarehouseEvent>;

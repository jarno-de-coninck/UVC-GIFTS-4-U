import { z } from 'zod';
import { RoutingKey } from './topology.js';

const uuid = z.uuid();
const timestamp = z.iso.datetime({ offset: true });
const nonEmpty = z.string().min(1);
const positiveInt = z.int().min(1);

export const RestockExtraRequestedEvent = z.object({
  event_id: uuid,
  event_type: z.literal(RoutingKey.RESTOCK_EXTRA_REQUESTED),
  event_version: z.literal(1),
  occurred_at: timestamp,
  producer: z.literal('CONTROL_TOWER'),
  correlation_id: uuid,
  causation_id: uuid.optional(),
  data: z.object({
    action_id: uuid,
    sku: nonEmpty,
    quantity: positiveInt,
    reason: nonEmpty,
  }),
});

export type RestockExtraRequestedEvent = z.infer<typeof RestockExtraRequestedEvent>;

export const ReprintRequestedEvent = z.object({
  event_id: uuid,
  event_type: z.literal(RoutingKey.REPRINT_REQUESTED),
  event_version: z.literal(1),
  occurred_at: timestamp,
  producer: z.literal('CONTROL_TOWER'),
  correlation_id: uuid,
  causation_id: uuid.optional(),
  data: z.object({
    action_id: uuid,
    order_id: uuid,
    order_item_id: uuid,
    sku: nonEmpty,
    quantity: positiveInt,
    reason: nonEmpty,
  }),
});

export type ReprintRequestedEvent = z.infer<typeof ReprintRequestedEvent>;

export const OrderPriorityChangedEvent = z.object({
  event_id: uuid,
  event_type: z.literal(RoutingKey.ORDER_PRIORITY_CHANGED),
  event_version: z.literal(1),
  occurred_at: timestamp,
  producer: z.literal('CONTROL_TOWER'),
  correlation_id: uuid,
  causation_id: uuid.optional(),
  data: z.object({
    order_id: uuid,
    is_priority: z.boolean(),
  }),
});

export type OrderPriorityChangedEvent = z.infer<typeof OrderPriorityChangedEvent>;

export const ControlTowerCommandEvent = z.discriminatedUnion('event_type', [
  RestockExtraRequestedEvent,
  ReprintRequestedEvent,
  OrderPriorityChangedEvent,
]);

export type ControlTowerCommandEvent = z.infer<typeof ControlTowerCommandEvent>;

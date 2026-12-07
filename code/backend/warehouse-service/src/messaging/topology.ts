import type { ChannelModel } from 'amqplib';

/** Shared topic exchange used by all GIFTS-4-U services (products/api-message-design.md). */
export const EXCHANGE = 'gifts4u.events';

/** Routing keys (= event_type) that warehouse-service consumes and publishes. */
export const RoutingKey = {
  // Consumed by warehouse
  ORDER_RECEIVED: 'order.received',
  RETURN_RESOLVED: 'return.resolved',
  SHIPMENT_DELIVERED: 'shipment.delivered',
  RESTOCK_CONFIRMED: 'restock.confirmed',
  RESTOCK_DISPATCHED: 'restock.dispatched',
  RESTOCK_DELAYED: 'restock.delayed',
  REPRINT_REQUESTED: 'reprint.requested',
  RESTOCK_EXTRA_REQUESTED: 'restock.extra.requested',
  ORDER_PRIORITY_CHANGED: 'order.priority_changed',

  // Published by warehouse
  STOCK_RESERVED: 'stock.reserved',
  STOCK_OUT_OF_STOCK: 'stock.out_of_stock',
  STOCK_LEVEL_CHANGED: 'stock.level_changed',
  RESTOCK_ORDERED: 'restock.ordered',
  RESTOCK_RECEIVED: 'restock.received',
  RETURN_RECEIVED: 'return.received',
  PRINT_REQUESTED: 'print.requested',
  TRANSPORT_REQUESTED: 'transport.requested',
} as const;

export const WAREHOUSE_ORDERS_QUEUE = 'warehouse.orders';
export const WAREHOUSE_RETURNS_QUEUE = 'warehouse.returns';
export const WAREHOUSE_SHIPMENTS_QUEUE = 'warehouse.shipments';
export const WAREHOUSE_RESTOCKS_QUEUE = 'warehouse.restocks';
export const WAREHOUSE_COMMANDS_QUEUE = 'warehouse.commands';

export interface QueueBinding {
  queue: string;
  routingKeys: readonly string[];
}

/** Queues owned by warehouse-service and the routing keys bound to each queue. */
export const BINDINGS: readonly QueueBinding[] = [
  { queue: WAREHOUSE_ORDERS_QUEUE, routingKeys: [RoutingKey.ORDER_RECEIVED] },
  { queue: WAREHOUSE_RETURNS_QUEUE, routingKeys: [RoutingKey.RETURN_RESOLVED] },
  { queue: WAREHOUSE_SHIPMENTS_QUEUE, routingKeys: [RoutingKey.SHIPMENT_DELIVERED] },
  {
    queue: WAREHOUSE_RESTOCKS_QUEUE,
    routingKeys: [
      RoutingKey.RESTOCK_CONFIRMED,
      RoutingKey.RESTOCK_DISPATCHED,
      RoutingKey.RESTOCK_DELAYED,
    ],
  },
  {
    queue: WAREHOUSE_COMMANDS_QUEUE,
    routingKeys: [
      RoutingKey.REPRINT_REQUESTED,
      RoutingKey.RESTOCK_EXTRA_REQUESTED,
      RoutingKey.ORDER_PRIORITY_CHANGED,
    ],
  },
];

/**
 * Declares the shared topic exchange and all durable warehouse queues/bindings.
 * Safe to run on every (re)connect because assert* calls are idempotent.
 */
export async function declareTopology(connection: ChannelModel): Promise<void> {
  const channel = await connection.createChannel();

  await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
  for (const { queue, routingKeys } of BINDINGS) {
    await channel.assertQueue(queue, { durable: true });
    for (const routingKey of routingKeys) {
      await channel.bindQueue(queue, EXCHANGE, routingKey);
    }
  }

  await channel.close();
}

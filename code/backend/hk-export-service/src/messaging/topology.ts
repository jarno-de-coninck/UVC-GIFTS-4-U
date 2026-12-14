/**
 * Names of everything HK uses in RabbitMQ, and the function that declares them.
 *
 * Follows the RabbitMQ setup in the API Message Design: one topic exchange for
 * all services, with the `event_type` as routing key. Every service declares
 * its own queues and binds only the messages it needs. Keep all names here, so
 * no exchange, queue or routing key is hard-coded anywhere else.
 *
 * @module messaging/topology
 */
import type { ChannelModel } from 'amqplib';

/** The shared topic exchange every service publishes to. */
export const EXCHANGE = 'gifts4u.events';

/** Routing keys (= `event_type`) of the messages HK receives and publishes. */
export const RoutingKey = {
  /** Received from the warehouse: a new restock order. */
  RESTOCK_ORDERED: 'restock.ordered',
  /** Published by HK. */
  RESTOCK_CONFIRMED: 'restock.confirmed',
  RESTOCK_DISPATCHED: 'restock.dispatched',
  RESTOCK_DELAYED: 'restock.delayed',
  TRANSPORT_REQUESTED: 'transport.requested',
} as const;

/** HK's own queue for restock orders from the warehouse. */
export const RESTOCK_ORDERS_QUEUE = 'hk-export.restock-orders';

/**
 * The queues HK consumes from and the routing keys bound to them.
 *
 * HK declares no queues for the messages it publishes: each receiving service
 * declares its own queue for those.
 */
export const BINDINGS = [{ queue: RESTOCK_ORDERS_QUEUE, routingKey: RoutingKey.RESTOCK_ORDERED }] as const;

/**
 * Declares the exchange and HK's queues and bindings on the broker.
 *
 * The assert calls create what is missing and do nothing when it already
 * exists, so this is safe to run on every (re)connect, for example after
 * RabbitMQ restarted without its data.
 *
 * @param connection - An open connection to the broker.
 */
export async function declareTopology(connection: ChannelModel): Promise<void> {
  const channel = await connection.createChannel();

  await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
  for (const { queue, routingKey } of BINDINGS) {
    await channel.assertQueue(queue, { durable: true });
    await channel.bindQueue(queue, EXCHANGE, routingKey);
  }

  await channel.close();
}

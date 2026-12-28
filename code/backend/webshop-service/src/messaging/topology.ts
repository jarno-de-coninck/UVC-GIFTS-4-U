/**
 * Names of everything the webshop uses to receive stock in RabbitMQ, and the function that declares them.
 *
 * Follows the RabbitMQ setup in the API Message Design: one topic exchange for all services, with the
 * `event_type` as routing key. Every service declares its own queues and binds only the messages it
 * needs. Keep all names here, so no exchange, queue or routing key is hard-coded anywhere else.
 *
 * The order flow of the webshop still uses the `orders` fanout exchange from the starter code
 * (see `lib/RabbitMQPublisher.ts`); it is not part of this topology.
 *
 * @module messaging/topology
 */
import type { ChannelModel } from 'amqplib';

/** The shared topic exchange every service publishes to. */
export const EXCHANGE = 'gifts4u.events';

/** Routing keys (= `event_type`) of the messages the webshop receives. */
export const RoutingKey = {
  /** Received from the warehouse: the stock of one SKU changed. */
  STOCK_LEVEL_CHANGED: 'stock.level_changed',
} as const;

/** The webshop's own queue for stock changes from the warehouse. */
export const STOCK_LEVELS_QUEUE = 'webshop.stock-levels';

/**
 * The queues the webshop consumes from and the routing keys bound to them.
 *
 * The webshop declares no queues for messages it publishes: each receiving service declares its own.
 */
export const BINDINGS = [{ queue: STOCK_LEVELS_QUEUE, routingKey: RoutingKey.STOCK_LEVEL_CHANGED }] as const;

/**
 * Declares the exchange and the webshop's queues and bindings on the broker.
 *
 * The assert calls create what is missing and do nothing when it already exists, so this is safe to
 * run on every (re)connect, for example after RabbitMQ restarted without its data. The queue is
 * durable, so stock changes sent while the webshop is down wait for it.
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

/**
 * Names of everything PRINTZ uses in RabbitMQ, and the function that declares them.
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

/** Routing keys (= `event_type`) of the messages PRINTZ receives and publishes. */
export const RoutingKey = {
  /** Received from the warehouse: print a new job, also for a reprint. */
  PRINT_REQUESTED: 'print.requested',
  /** Received from DHL: with leg `WAREHOUSE_TO_PRINTZ` the blanks have arrived, so the job can be printed. */
  SHIPMENT_DELIVERED: 'shipment.delivered',
  /** Published by PRINTZ. */
  PRINT_STARTED: 'print.started',
  PRINT_COMPLETED: 'print.completed',
  PRINT_READY_TO_SHIP: 'print.ready_to_ship',
  PRINT_DELAYED: 'print.delayed',
  PRINT_FAILED: 'print.failed',
  TRANSPORT_REQUESTED: 'transport.requested',
} as const;

/** PRINTZ's own queue for print requests from the warehouse. */
export const PRINT_REQUESTS_QUEUE = 'printz.print-requests';

/** PRINTZ's own queue for DHL deliveries, to know when the blanks have arrived. */
export const SHIPMENTS_QUEUE = 'printz.shipments';

/**
 * The queues PRINTZ consumes from and the routing keys bound to them.
 *
 * PRINTZ declares no queues for the messages it publishes: each receiving
 * service declares its own queue for those.
 */
export const BINDINGS = [
  { queue: PRINT_REQUESTS_QUEUE, routingKey: RoutingKey.PRINT_REQUESTED },
  { queue: SHIPMENTS_QUEUE, routingKey: RoutingKey.SHIPMENT_DELIVERED },
] as const;

/**
 * Declares the exchange and PRINTZ's queues and bindings on the broker.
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

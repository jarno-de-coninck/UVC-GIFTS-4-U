/**
 * Names of everything DHL uses in RabbitMQ, and the function that declares them.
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

/** Routing keys (= `event_type`) of the messages DHL receives and publishes. */
export const RoutingKey = {
  /** Received from the Warehouse, PRINTZ, HK Export and the Webshop: transport one leg. */
  TRANSPORT_REQUESTED: 'transport.requested',
  /** Received from the Control Tower: deliver a failed shipment again. */
  SHIPMENT_REDELIVERY_REQUESTED: 'shipment.redelivery.requested',
  /** Published by DHL. */
  SHIPMENT_REGISTERED: 'shipment.registered',
  SHIPMENT_PICKED_UP: 'shipment.picked_up',
  SHIPMENT_IN_TRANSIT: 'shipment.in_transit',
  SHIPMENT_DELIVERED: 'shipment.delivered',
  SHIPMENT_DELAYED: 'shipment.delayed',
  SHIPMENT_FAILED: 'shipment.failed',
} as const;

/** DHL's own queue for transport requests from the other services. */
export const TRANSPORT_REQUESTS_QUEUE = 'dhl.transport-requests';

/** DHL's own queue for re-delivery requests from the Control Tower. */
export const REDELIVERY_REQUESTS_QUEUE = 'dhl.redelivery-requests';

/**
 * The queues DHL consumes from and the routing keys bound to them.
 *
 * DHL declares no queues for the messages it publishes: each receiving service
 * declares its own queue for those.
 */
export const BINDINGS = [
  { queue: TRANSPORT_REQUESTS_QUEUE, routingKey: RoutingKey.TRANSPORT_REQUESTED },
  { queue: REDELIVERY_REQUESTS_QUEUE, routingKey: RoutingKey.SHIPMENT_REDELIVERY_REQUESTED },
] as const;

/**
 * Declares the exchange and DHL's queues and bindings on the broker.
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

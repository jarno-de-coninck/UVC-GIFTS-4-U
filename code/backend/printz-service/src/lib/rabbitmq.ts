/**
 * The service-wide RabbitMQ connection instance.
 *
 * Kept in its own module so the app and server can share it, while tests can
 * construct their own instances instead. Creating it does not connect yet:
 * `server.ts` calls `connect()` on startup.
 *
 * @module lib/rabbitmq
 */
import type { ChannelModel } from 'amqplib';
import { RabbitMQConnection } from './RabbitMQConnection.js';
import { PRINT_REQUESTS_QUEUE, SHIPMENTS_QUEUE, declareTopology } from '../messaging/topology.js';
import { consume } from '../messaging/consume.js';
import { ChannelSender } from '../messaging/ChannelSender.js';
import { printRequestConsumer, shipmentConsumer } from '../consumers/index.js';

/** Shared sender for PRINTZ's events; it has an open channel while PRINTZ is connected. */
export const channelSender = new ChannelSender();

/**
 * Runs on every (re)connect: declares PRINTZ's exchange and queues first,
 * because RabbitMQ may have restarted without them, then opens the channel to
 * publish on and starts consuming, because both need the exchange and queue to exist.
 */
async function setUpBroker(connection: ChannelModel): Promise<void> {
  await declareTopology(connection);
  await channelSender.open(connection);
  await consume(connection, PRINT_REQUESTS_QUEUE, (message) => printRequestConsumer.handle(message));
  await consume(connection, SHIPMENTS_QUEUE, (message) => shipmentConsumer.handle(message));
}

/** Shared connection to the broker in `RABBITMQ_URL`. */
export const rabbitMQConnection = new RabbitMQConnection(
  process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672',
  { onConnect: setUpBroker },
);

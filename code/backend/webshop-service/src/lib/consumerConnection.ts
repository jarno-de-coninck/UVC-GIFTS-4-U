/**
 * The service-wide RabbitMQ connection that receives the warehouse's stock changes and publishes the orders.
 *
 * Kept in its own module so the app and server can share it, while tests can construct their own
 * instances instead. Creating it does not connect yet: `server.ts` calls `connect()` on startup.
 *
 * @module lib/consumerConnection
 */
import type { ChannelModel } from 'amqplib';
import { RabbitMQConnection } from './RabbitMQConnection.js';
import { STOCK_LEVELS_QUEUE, declareTopology } from '../messaging/topology.js';
import { ChannelSender } from '../messaging/ChannelSender.js';
import { consume } from '../messaging/consume.js';
import { stockLevelConsumer } from '../consumers/index.js';

/** Shared sender for the webshop's messages; it has an open channel while the webshop is connected. */
export const channelSender = new ChannelSender();

/**
 * Runs on every (re)connect: declares the webshop's exchange and queue first, then opens the channel to
 * publish on and starts consuming, because both need the exchange and queue to exist.
 */
async function setUpBroker(connection: ChannelModel): Promise<void> {
  await declareTopology(connection);
  await channelSender.open(connection);
  await consume(connection, STOCK_LEVELS_QUEUE, (message) => stockLevelConsumer.handle(message));
}

/** Shared connection to the broker in `RABBITMQ_URL`. */
export const rabbitMQConnection = new RabbitMQConnection(
  process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672',
  { onConnect: setUpBroker },
);

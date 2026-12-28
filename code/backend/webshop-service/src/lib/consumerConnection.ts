/**
 * The service-wide RabbitMQ connection that receives the warehouse's stock changes.
 *
 * Kept in its own module so the app and server can share it, while tests can construct their own
 * instances instead. Creating it does not connect yet: `server.ts` calls `connect()` on startup.
 *
 * Separate from `lib/rabbitmq.ts`, which only publishes orders to the `orders` exchange (starter code).
 *
 * @module lib/consumerConnection
 */
import type { ChannelModel } from 'amqplib';
import { RabbitMQConnection } from './RabbitMQConnection.js';
import { STOCK_LEVELS_QUEUE, declareTopology } from '../messaging/topology.js';
import { consume } from '../messaging/consume.js';
import { stockLevelConsumer } from '../consumers/index.js';

/**
 * Runs on every (re)connect: declares the webshop's exchange and queue first,
 * then starts consuming, because consuming needs the queue to exist.
 */
async function setUpBroker(connection: ChannelModel): Promise<void> {
  await declareTopology(connection);
  await consume(connection, STOCK_LEVELS_QUEUE, (message) => stockLevelConsumer.handle(message));
}

/** Shared connection to the broker in `RABBITMQ_URL`. */
export const rabbitMQConnection = new RabbitMQConnection(
  process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672',
  { onConnect: setUpBroker },
);

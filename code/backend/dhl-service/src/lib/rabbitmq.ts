/**
 * The service-wide RabbitMQ connection instance.
 *
 * Kept in its own module so the app and server can share it, while tests can
 * construct their own instances instead. Creating it does not connect yet:
 * `server.ts` calls `connect()` on startup.
 *
 * @module lib/rabbitmq
 */
import { RabbitMQConnection } from './RabbitMQConnection.js';
import { declareTopology } from '../messaging/topology.js';

/** Shared connection to the broker in `RABBITMQ_URL`. Declares DHL's exchange and queues on every connect. */
export const rabbitMQConnection = new RabbitMQConnection(
  process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672',
  { onConnect: declareTopology },
);

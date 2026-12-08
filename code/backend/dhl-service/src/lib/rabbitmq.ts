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

/** Shared connection to the broker in `RABBITMQ_URL`. */
export const rabbitMQConnection = new RabbitMQConnection(
  process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672',
);

/**
 * Entry point for the control-tower-service.
 *
 * Receives the orders the webshop publishes and saves them.
 *
 * @module server
 */
// Must be the first import: the code below reads process.env
import 'dotenv/config';
import amqp from 'amqplib';
import { handleEvent } from './handleEvent.js';
import { app } from './app.js';

/** Fanout exchange the webshop publishes orders to. */
const ORDERS_EXCHANGE = 'orders';

/** The Control Tower's own queue on the orders exchange, so it gets its own copy of every order. */
const ORDERS_QUEUE = 'control-tower.orders';

const connection = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672');
// amqplib doesn't reconnect by itself: without this the service keeps running but gets no orders anymore.
// So it stops instead, and Docker (restart: unless-stopped) starts it again with a new connection
connection.on('error', (error) => console.error('RabbitMQ connection error:', error));
connection.on('close', () => {
  console.error('RabbitMQ connection closed, stopping so the service is restarted');
  process.exit(1);
});
const channel = await connection.createChannel();
// assert* creates the exchange/queue if they don't exist yet, with the same settings as the webshop
await channel.assertExchange(ORDERS_EXCHANGE, 'fanout', { durable: true });
await channel.assertQueue(ORDERS_QUEUE, { durable: true });
await channel.bindQueue(ORDERS_QUEUE, ORDERS_EXCHANGE, '');

await channel.consume(ORDERS_QUEUE, async (msg) => {
  // RabbitMQ sends null when the consumer is cancelled, e.g. the queue was deleted
  if (!msg) return;
  try {
    await handleEvent(JSON.parse(msg.content.toString()));
    channel.ack(msg);
  } catch (error) {
    // Reject without requeueing, so one broken message can't crash the service again and again
    console.error('Could not process event, message rejected:', error);
    channel.nack(msg, false, false);
  }
});
console.log(`Waiting for orders on queue "${ORDERS_QUEUE}"`);

const PORT = process.env.PORT || 4007;
app.listen(PORT, () => console.log(`Control Tower API running at http://localhost:${PORT}`));

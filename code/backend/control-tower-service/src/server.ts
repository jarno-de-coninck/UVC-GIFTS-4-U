/**
 * Entry point for the control-tower-service.
 *
 * Receives the events of all partners, passes them to handleEvent, and starts the REST API.
 *
 * @module server
 */
// Must be the first import: the code below reads process.env
import 'dotenv/config';
import amqp, { type ConsumeMessage } from 'amqplib';
import { handleEvent } from './handleEvent.js';
import { startLeadTimeChecks } from './leadTime.js';
import { startOutbox } from './lib/outbox.js';
import { sendAllB2bAlerts } from './lib/b2bAlerts.js';
import { app } from './app.js';

/** Fanout exchange the webshop publishes orders to. Remove once the webshop publishes to the events exchange. */
const ORDERS_EXCHANGE = 'orders';

/** The Control Tower's own queue on the orders exchange, so it gets its own copy of every order. */
const ORDERS_QUEUE = 'control-tower.orders';

/** Topic exchange every partner publishes to, with the event type as routing key (products/api-message-design.md, RabbitMQ setup). */
const EVENTS_EXCHANGE = 'gifts4u.events';

/** The Control Tower's own queue on the events exchange. */
const EVENTS_QUEUE = 'control-tower.events';

const connection = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672');
// amqplib doesn't reconnect by itself: without this the service keeps running but gets no events anymore.
// So it stops instead, and Docker (restart: unless-stopped) starts it again with a new connection
connection.on('error', (error) => console.error('RabbitMQ connection error:', error));
connection.on('close', () => {
  console.error('RabbitMQ connection closed, stopping so the service is restarted');
  // Send the waiting B2B emails first: they don't need RabbitMQ (US-CT-26)
  void sendAllB2bAlerts().finally(() => process.exit(1));
});
const channel = await connection.createChannel();
// assert* creates the exchange/queue if they don't exist yet, with the same settings as the publishers
await channel.assertExchange(ORDERS_EXCHANGE, 'fanout', { durable: true });
await channel.assertQueue(ORDERS_QUEUE, { durable: true });
await channel.bindQueue(ORDERS_QUEUE, ORDERS_EXCHANGE, '');
await channel.assertExchange(EVENTS_EXCHANGE, 'topic', { durable: true });
await channel.assertQueue(EVENTS_QUEUE, { durable: true });
// '#' matches every routing key, so the Control Tower gets every event
await channel.bindQueue(EVENTS_QUEUE, EVENTS_EXCHANGE, '#');

/** Handles one message from either queue. */
async function onMessage(msg: ConsumeMessage | null): Promise<void> {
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
}

// One unacknowledged message per consumer: RabbitMQ sends the next one only after onMessage acked or nacked this one.
// So the events of a queue are handled in the order they were sent, also the backlog after a restart, where
// handling them in parallel could e.g. handle a restock.delayed before its restock.ordered and skip it.
// Before consume: it only applies to consumers that start after it
await channel.prefetch(1);
await channel.consume(ORDERS_QUEUE, onMessage);
await channel.consume(EVENTS_QUEUE, onMessage);
console.log(`Waiting for events on queues "${ORDERS_QUEUE}" and "${EVENTS_QUEUE}"`);

startLeadTimeChecks();

// Sends the commands of partner actions; persistent, so RabbitMQ keeps them through a restart
startOutbox((routingKey, content) =>
  channel.publish(EVENTS_EXCHANGE, routingKey, content, { persistent: true, contentType: 'application/json' }),
);

// Docker stops the service with SIGTERM: send the waiting B2B emails first, so a restart doesn't lose them (US-CT-26)
process.once('SIGTERM', () => void sendAllB2bAlerts().finally(() => process.exit(0)));

const PORT = process.env.PORT || 4007;
app.listen(PORT, () => console.log(`Control Tower API running at http://localhost:${PORT}`));

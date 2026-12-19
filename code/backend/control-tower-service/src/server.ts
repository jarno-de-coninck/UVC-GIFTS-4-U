/**
 * Entry point for the control-tower-service.
 *
 * Starts the REST API, then receives the events of all partners and passes them to handleEvent.
 *
 * @module server
 */
// Must be the first import: the code below reads process.env
import 'dotenv/config';
import amqp, { type ChannelModel, type ConsumeMessage } from 'amqplib';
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

/** Keeps the events that could not be processed, so they can be looked at and sent again (US-CT-40 AC4). Nothing reads it. */
const DEAD_LETTER_QUEUE = 'control-tower.dead-letter';

/** How often an event that fails is tried again before it goes to the dead-letter queue. */
const MAX_RETRIES = 3;

/** Pause before each retry, so a short problem, like a locked database, has time to pass. */
const RETRY_DELAY_MS = 1000;

/** Longest reason sent to the dead-letter queue: RabbitMQ closes the connection on a header that is too large. The log has the full error. */
const MAX_REASON_LENGTH = 1000;

/** Pause before the next try to connect, while RabbitMQ is not available. */
const CONNECT_RETRY_MS = 5000;

// Docker stops the service with SIGTERM: send the waiting B2B emails first, so a restart doesn't lose them (US-CT-26)
process.once('SIGTERM', () => void sendAllB2bAlerts().finally(() => process.exit(0)));

// Before connecting: the saved orders can be seen while RabbitMQ is not available (US-CT-40 AC5)
const PORT = process.env.PORT || 4007;
app.listen(PORT, (error) => {
  // Stops a second copy, e.g. npm run dev next to Docker: without its API it would still take events away from the first one
  if (error) throw error;
  console.log(`Control Tower API running at http://localhost:${PORT}`);
});

/** Connects to RabbitMQ, and keeps trying until it is available. */
async function connectToRabbitMQ(): Promise<ChannelModel> {
  for (;;) {
    try {
      return await amqp.connect(process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672');
    } catch (error) {
      console.warn(`RabbitMQ is not available, trying again in ${CONNECT_RETRY_MS / 1000} seconds:`, error);
      await new Promise((resolve) => setTimeout(resolve, CONNECT_RETRY_MS));
    }
  }
}

const connection = await connectToRabbitMQ();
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

/**
 * Processes one message, and tries again when that fails. It retries here instead of giving the message back to RabbitMQ,
 * so the events after it wait and the order is kept.
 *
 * @throws The last error, when the message also failed on every retry.
 */
async function processWithRetries(msg: ConsumeMessage): Promise<void> {
  for (let retry = 1; ; retry++) {
    try {
      return await handleEvent(JSON.parse(msg.content.toString()));
    } catch (error) {
      if (retry > MAX_RETRIES) throw error;
      console.warn(`Could not process event, retry ${retry} of ${MAX_RETRIES}:`, error);
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    }
  }
}

/** Handles one message from either queue. One that keeps failing moves to the dead-letter queue, so the events after it continue. */
async function onMessage(msg: ConsumeMessage | null): Promise<void> {
  // RabbitMQ sends null when the consumer is cancelled, e.g. the queue was deleted
  if (!msg) return;
  try {
    await processWithRetries(msg);
  } catch (error) {
    console.error(`Could not process event, message moved to "${DEAD_LETTER_QUEUE}":`, error);
    // Each time, not only on startup: RabbitMQ drops a message for a queue that was deleted, without an error
    await channel.assertQueue(DEAD_LETTER_QUEUE, { durable: true });
    // The original message, with the reason next to it. Sent before the ack, so the event is never in neither queue
    channel.sendToQueue(DEAD_LETTER_QUEUE, msg.content, {
      persistent: true,
      headers: { reason: String(error).slice(0, MAX_REASON_LENGTH) },
    });
  }
  channel.ack(msg);
}

// One unacknowledged message at a time: RabbitMQ sends the next one only after onMessage acked this one.
// So the events of a queue are handled in the order they were sent, also the backlog after a restart, where
// handling them in parallel could e.g. handle a restock.delayed before its restock.ordered and skip it.
// true: shared by both queues, so a status of an order can't overtake the order while that is tried again.
// Before consume: it only applies to consumers that start after it
await channel.prefetch(1, true);
await channel.consume(ORDERS_QUEUE, onMessage);
await channel.consume(EVENTS_QUEUE, onMessage);
console.log(`Waiting for events on queues "${ORDERS_QUEUE}" and "${EVENTS_QUEUE}"`);

startLeadTimeChecks();

// Sends the commands of partner actions; persistent, so RabbitMQ keeps them through a restart
startOutbox((routingKey, content) =>
  channel.publish(EVENTS_EXCHANGE, routingKey, content, { persistent: true, contentType: 'application/json' }),
);

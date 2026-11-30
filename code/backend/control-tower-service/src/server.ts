/**
 * Entry point for the control-tower-service.
 *
 * Receives the orders the webshop publishes and logs them.
 *
 * @module server
 */
// Must be the first import: the code below reads process.env
import 'dotenv/config';
import amqp from 'amqplib';

/** Fanout exchange the webshop publishes orders to. */
const ORDERS_EXCHANGE = 'orders';

/** The Control Tower's own queue on the orders exchange, so it gets its own copy of every order. */
const ORDERS_QUEUE = 'control-tower.orders';

const connection = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672');
const channel = await connection.createChannel();
// assert* creates the exchange/queue if they don't exist yet, with the same settings as the webshop
await channel.assertExchange(ORDERS_EXCHANGE, 'fanout', { durable: true });
await channel.assertQueue(ORDERS_QUEUE, { durable: true });
await channel.bindQueue(ORDERS_QUEUE, ORDERS_EXCHANGE, '');

await channel.consume(ORDERS_QUEUE, (msg) => {
  // RabbitMQ sends null when the consumer is cancelled, e.g. the queue was deleted
  if (!msg) return;
  console.log('Received order:', JSON.parse(msg.content.toString()));
  channel.ack(msg);
});
console.log(`Waiting for orders on queue "${ORDERS_QUEUE}"`);

/**
 * Entry point for the webshop-service.
 *
 * Loads environment variables, starts the HTTP server and then connects to RabbitMQ in the
 * background. The catalogue is served from the webshop's own database, so the service does not
 * need RabbitMQ (or any other service) to start: until the broker is reachable the webshop shows
 * the stock it already has.
 *
 * @module server
 */
// Must be the first import: other modules read process.env when they are loaded
import 'dotenv/config';
import { app } from './app.js';
import { channelSender, rabbitMQConnection } from './lib/consumerConnection.js';
import { prisma } from './lib/prisma.js';
import { EventPublisher } from './messaging/EventPublisher.js';
import { DEFAULT_BATCH_SIZE, DEFAULT_INTERVAL_MS, OutboxRelay } from './messaging/OutboxRelay.js';

const PORT = process.env.PORT || 4002;
const NODE_ENV = process.env.NODE_ENV || 'development';
// An empty or invalid value gives 0 or NaN and falls back to the default
const OUTBOX_RELAY_INTERVAL_MS = Number(process.env.OUTBOX_RELAY_INTERVAL_MS) || DEFAULT_INTERVAL_MS;
const OUTBOX_RELAY_BATCH_SIZE = Number(process.env.OUTBOX_RELAY_BATCH_SIZE) || DEFAULT_BATCH_SIZE;

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`Environment: ${NODE_ENV}`);
});

// Receives the warehouse's stock changes; retries with backoff and reconnects by itself
void rabbitMQConnection.connect();

// Publishes the saved orders; while RabbitMQ is not connected they wait in the outbox
new OutboxRelay(prisma, new EventPublisher(channelSender), OUTBOX_RELAY_INTERVAL_MS, OUTBOX_RELAY_BATCH_SIZE).start();

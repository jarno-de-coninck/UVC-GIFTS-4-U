/**
 * Entry point for the printz-service.
 *
 * Loads environment variables, starts the HTTP server and then connects to
 * RabbitMQ in the background, so /health responds while the broker is not
 * reachable yet, and starts the outbox relay that publishes PRINTZ's events.
 * The service needs no other services to start.
 *
 * @module server
 */
// Must be the first import: other modules read process.env when they are loaded
import 'dotenv/config';
import { app } from './app.js';
import { prisma } from './lib/prisma.js';
import { channelSender, rabbitMQConnection } from './lib/rabbitmq.js';
import { EventPublisher } from './messaging/EventPublisher.js';
import { DEFAULT_BATCH_SIZE, DEFAULT_INTERVAL_MS, OutboxRelay } from './messaging/OutboxRelay.js';

const PORT = process.env.PORT || 4004;
const NODE_ENV = process.env.NODE_ENV || 'development';
// Number('') and Number('abc') give 0 and NaN, so an empty or invalid value falls back to the default
const OUTBOX_RELAY_INTERVAL_MS = Number(process.env.OUTBOX_RELAY_INTERVAL_MS) || DEFAULT_INTERVAL_MS;
const OUTBOX_RELAY_BATCH_SIZE = Number(process.env.OUTBOX_RELAY_BATCH_SIZE) || DEFAULT_BATCH_SIZE;

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`Environment: ${NODE_ENV}`);
});

void rabbitMQConnection.connect();

// Started right away: rounds while RabbitMQ is not connected yet leave the events in the outbox
new OutboxRelay(prisma, new EventPublisher(channelSender), OUTBOX_RELAY_INTERVAL_MS, OUTBOX_RELAY_BATCH_SIZE).start();

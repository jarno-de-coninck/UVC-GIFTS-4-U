/**
 * Entry point for the hk-export-service.
 *
 * Loads environment variables, starts the HTTP server and then connects to
 * RabbitMQ in the background, so /health responds while the broker is not
 * reachable yet, and starts the outbox relay that publishes HK's events.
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
import { OutboxRelay } from './messaging/OutboxRelay.js';

const PORT = process.env.PORT || 4006;
const NODE_ENV = process.env.NODE_ENV || 'development';

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`Environment: ${NODE_ENV}`);
});

void rabbitMQConnection.connect();

// Started right away: rounds while RabbitMQ is not connected yet leave the events in the outbox
new OutboxRelay(prisma, new EventPublisher(channelSender)).start();

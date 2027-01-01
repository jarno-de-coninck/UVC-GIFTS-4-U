/**
 * Express app for the printz-service.
 *
 * Kept separate from `server.ts` so tests can import the app without
 * opening a port.
 *
 * @module app
 */
import express from 'express';
import { prisma } from './lib/prisma.js';
import { rabbitMQConnection } from './lib/rabbitmq.js';
import { createCapacityRouter } from './routes/capacity.js';
import { createPrintJobsRouter } from './routes/printJobs.js';
import { createScenariosRouter } from './routes/scenarios.js';

/** The configured Express app. */
export const app = express();

app.use(express.json());

/**
 * `GET /health` - liveness check used to see if the service is up.
 *
 * Always responds `200` while the service runs, also when RabbitMQ is down:
 * the service itself is up and keeps reconnecting. `broker` shows the state.
 */
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'printz-service',
    environment: process.env.NODE_ENV || 'development',
    broker: rabbitMQConnection.isConnected ? 'connected' : 'disconnected',
  });
});

app.use(createPrintJobsRouter(prisma));
app.use(createScenariosRouter(prisma));
app.use(createCapacityRouter(prisma));

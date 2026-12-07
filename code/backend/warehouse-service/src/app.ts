/**
 * Express app for the warehouse-service.
 *
 * Kept separate from `server.ts` so tests can import it without connecting to
 * RabbitMQ or opening a port.
 *
 * @module app
 */
import express from 'express';

/** The configured Express app. */
export const app = express();

app.use(express.json());

/** `GET /health` - liveness check used to see if the service is up. */
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'warehouse-service', environment: process.env.NODE_ENV || 'development' });
});

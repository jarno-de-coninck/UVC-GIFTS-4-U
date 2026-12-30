/**
 * Express app for the webshop-service.
 *
 * Kept separate from `server.ts` so tests can import the app without
 * connecting to RabbitMQ or opening a port.
 *
 * @module app
 */
import express from 'express';
import cors from 'cors';
import { ordersRouter } from './routes/orders.js';
import { productsRouter } from './routes/products.js';
import { uploadsRouter } from './routes/uploads.js';
import { errorHandler } from './middleware/errorHandling.js';
import { rabbitMQConnection } from './lib/consumerConnection.js';

/** The configured Express app with all routes mounted. */
export const app = express();

app.use(express.json());
app.use(cors());

/**
 * `GET /health` - liveness check used to see if the service is up.
 *
 * Always responds `200` while the service runs, also when RabbitMQ is down: the service itself is
 * up, shows the cached stock and keeps reconnecting. `broker` shows the state of that connection.
 */
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'webshop-service',
    environment: process.env.NODE_ENV || 'development',
    broker: rabbitMQConnection.isConnected ? 'connected' : 'disconnected',
  });
});

app.use('/orders', ordersRouter);
app.use('/products', productsRouter);
app.use('/uploads', uploadsRouter);

// Last, so it catches the errors of every route above
app.use(errorHandler);

/**
 * Express app for the control-tower-service (products/api-specification.md, Control Tower).
 *
 * Kept separate from `server.ts` so tests can import the app without connecting to RabbitMQ or opening a port.
 *
 * @module app
 */
import express from 'express';
import { ordersRouter } from './routes/orders.js';
import { stockRouter } from './routes/stock.js';
import { actionsRouter } from './routes/actions.js';
import { trendsRouter } from './routes/trends.js';
import { restockOrdersRouter } from './routes/restockOrders.js';
import { kpisRouter } from './routes/kpis.js';
import { notificationsRouter } from './routes/notifications.js';
import { partnerPerformanceRouter } from './routes/partnerPerformance.js';
import { exceptionsRouter } from './routes/exceptions.js';
import { errorHandler } from './middleware/errorHandling.js';

/** The configured Express app with all routes mounted. */
export const app = express();

app.use(express.json());

/** `GET /health` - liveness check used to see if the service is up. */
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'control-tower-service' });
});

app.use('/orders', ordersRouter);
app.use('/stock', stockRouter);
app.use('/actions', actionsRouter);
app.use('/trends', trendsRouter);
app.use('/restock-orders', restockOrdersRouter);
app.use('/kpis', kpisRouter);
app.use('/notifications', notificationsRouter);
app.use('/partner-performance', partnerPerformanceRouter);
app.use('/exceptions', exceptionsRouter);

// Last, so it catches the errors of every route above
app.use(errorHandler);

import express from 'express';
import { inventoryRouter } from './routes/inventory.js';
import { seasonalThresholdsRouter } from './routes/seasonalThresholds.js';
import { errorHandler } from './middleware/errorHandling.js';

export const app = express();

app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'warehouse-service', environment: process.env.NODE_ENV || 'development' });
});

app.use('/inventory', inventoryRouter);
app.use('/seasonal-thresholds', seasonalThresholdsRouter);
app.use(errorHandler);

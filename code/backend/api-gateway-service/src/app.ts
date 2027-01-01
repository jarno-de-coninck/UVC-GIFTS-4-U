/**
 * Express app for the api-gateway-service.
 *
 * Kept separate from `server.ts` so tests can import the app without
 * opening a port. The route modules read the `*_SERVICE_URL` variables
 * when they are imported, so set those before importing this module.
 *
 * @module app
 */
import express from 'express';
import cors from 'cors';
import { warehouseProxy } from './routes/warehouse.js';
import { controlTowerProxy } from './routes/controlTower.js';
import { hkExportProxy } from './routes/hkExport.js';
import { dhlProxy } from './routes/dhl.js';
import { webshopProxy } from './routes/webshop.js';
import { printzProxy } from './routes/printz.js';
import { errorHandler } from './middleware/errorHandling.js';

const NODE_ENV = process.env.NODE_ENV || 'development';

/** The configured Express app. */
export const app = express();

app.use(express.json());
app.use(cors());

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'api-gateway-service',
    environment: NODE_ENV,
    upstreams: {
      warehouseService: process.env.WAREHOUSE_SERVICE_URL || 'http://localhost:4003',
      controlTowerService: process.env.CONTROL_TOWER_SERVICE_URL || 'http://localhost:4007',
      webshopService: process.env.WEBSHOP_SERVICE_URL || 'http://localhost:4002',
      hkExportService: process.env.HK_EXPORT_SERVICE_URL || 'http://localhost:4006',
      dhlService: process.env.DHL_SERVICE_URL || 'http://localhost:4005',
      printzService: process.env.PRINTZ_SERVICE_URL || 'http://localhost:4004',
    },
  });
});

app.use(warehouseProxy);
app.use(controlTowerProxy);
app.use(hkExportProxy);
app.use(dhlProxy);
app.use(webshopProxy);
app.use(printzProxy);

// No proxy matched: answer in the error format of products/api-specification.md
app.use((req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `No route for ${req.method} ${req.path}` } });
});

app.use(errorHandler);

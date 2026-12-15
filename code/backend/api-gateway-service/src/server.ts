// Load .env before the route modules are evaluated: they read CAR_SERVICE_URL/AUTH_SERVICE_URL at import time
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { carsProxy, CARS_PATHS } from './routes/cars.js';
import { authProxy, AUTH_PATHS } from './routes/auth.js';
import { warehouseProxy, WAREHOUSE_PATHS } from './routes/warehouse.js';
import { webshopProxy, WEBSHOP_PATHS } from './routes/webshop.js';
import { controlTowerProxy, CONTROL_TOWER_PATHS } from './routes/controlTower.js';
import { hkExportProxy, HK_EXPORT_PATHS } from './routes/hkExport.js';
import { dhlProxy, DHL_PATHS } from './routes/dhl.js';
import { errorHandler } from './middleware/errorHandling.js';

const PORT = process.env.PORT || 3000;
const NODE_ENV = process.env.NODE_ENV || 'development';

const app = express();

app.use(express.json());
app.use(cors());

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'api-gateway-service',
    environment: NODE_ENV,
    upstreams: {
      carService: process.env.CAR_SERVICE_URL || 'http://localhost:4000',
      authService: process.env.AUTH_SERVICE_URL || 'http://localhost:4001',
      warehouseService: process.env.WAREHOUSE_SERVICE_URL || 'http://localhost:4003',
      webshopService: process.env.WEBSHOP_SERVICE_URL || 'http://localhost:4002',
      controlTowerService: process.env.CONTROL_TOWER_SERVICE_URL || 'http://localhost:4007',
      hkExportService: process.env.HK_EXPORT_SERVICE_URL || 'http://localhost:4006',
      dhlService: process.env.DHL_SERVICE_URL || 'http://localhost:4005',
    },
  });
});

app.use(warehouseProxy);
app.use(webshopProxy);
app.use(controlTowerProxy);
app.use(hkExportProxy);
app.use(dhlProxy);
app.use(authProxy);
app.use(carsProxy);

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use(errorHandler);

app.listen(PORT, () => {
  const carServiceUrl = process.env.CAR_SERVICE_URL || 'http://localhost:4000';
  const authUrl = process.env.AUTH_SERVICE_URL || 'http://localhost:4001';
  const warehouseUrl = process.env.WAREHOUSE_SERVICE_URL || 'http://localhost:4003';
  const webshopUrl = process.env.WEBSHOP_SERVICE_URL || 'http://localhost:4002';
  const controlTowerUrl = process.env.CONTROL_TOWER_SERVICE_URL || 'http://localhost:4007';
  const hkExportUrl = process.env.HK_EXPORT_SERVICE_URL || 'http://localhost:4006';
  const dhlUrl = process.env.DHL_SERVICE_URL || 'http://localhost:4005';
  console.log(`API gateway running at http://localhost:${PORT}`);
  console.log(`Environment: ${NODE_ENV}`);
  AUTH_PATHS.forEach((path) => console.log(`→ ${path.padEnd(18)} → ${authUrl} (public)`));
  CARS_PATHS.forEach((path) => console.log(`→ ${path.padEnd(18)} → ${carServiceUrl} (public)`));
  WAREHOUSE_PATHS.forEach((path) => console.log(`→ ${path.padEnd(18)} → ${warehouseUrl} (public)`));
  WEBSHOP_PATHS.forEach((path) => console.log(`→ ${path.padEnd(18)} → ${webshopUrl} (public)`));
  CONTROL_TOWER_PATHS.forEach((path) => console.log(`→ ${path.padEnd(18)} → ${controlTowerUrl} (public)`));
  HK_EXPORT_PATHS.forEach((path) => console.log(`→ ${path.padEnd(18)} → ${hkExportUrl} (public)`));
  DHL_PATHS.forEach((path) => console.log(`→ ${path.padEnd(18)} → ${dhlUrl} (public)`));
});

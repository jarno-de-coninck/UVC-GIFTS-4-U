// Load .env before the route modules are evaluated: they read the *_SERVICE_URL variables at import time
import 'dotenv/config';
import { app } from './app.js';
import { WAREHOUSE_PATHS } from './routes/warehouse.js';
import { CONTROL_TOWER_PATHS } from './routes/controlTower.js';
import { HK_EXPORT_PATHS } from './routes/hkExport.js';
import { DHL_PATHS } from './routes/dhl.js';
import { WEBSHOP_PATHS } from './routes/webshop.js';
import { PRINTZ_PATHS } from './routes/printz.js';

const PORT = process.env.PORT || 3000;
const NODE_ENV = process.env.NODE_ENV || 'development';

app.listen(PORT, () => {
  const warehouseUrl = process.env.WAREHOUSE_SERVICE_URL || 'http://localhost:4003';
  const controlTowerUrl = process.env.CONTROL_TOWER_SERVICE_URL || 'http://localhost:4007';
  const webshopUrl = process.env.WEBSHOP_SERVICE_URL || 'http://localhost:4002';
  const hkExportUrl = process.env.HK_EXPORT_SERVICE_URL || 'http://localhost:4006';
  const dhlUrl = process.env.DHL_SERVICE_URL || 'http://localhost:4005';
  const printzUrl = process.env.PRINTZ_SERVICE_URL || 'http://localhost:4004';
  console.log(`API gateway running at http://localhost:${PORT}`);
  console.log(`Environment: ${NODE_ENV}`);
  WAREHOUSE_PATHS.forEach((path) => console.log(`→ ${path.padEnd(18)} → ${warehouseUrl} (public)`));
  CONTROL_TOWER_PATHS.forEach((path) => console.log(`→ ${path.padEnd(18)} → ${controlTowerUrl} (public)`));
  WEBSHOP_PATHS.forEach((path) => console.log(`→ ${path.padEnd(18)} → ${webshopUrl} (public)`));
  HK_EXPORT_PATHS.forEach((path) => console.log(`→ ${path.padEnd(18)} → ${hkExportUrl} (public)`));
  DHL_PATHS.forEach((path) => console.log(`→ ${path.padEnd(18)} → ${dhlUrl} (public)`));
  PRINTZ_PATHS.forEach((path) => console.log(`→ ${path.padEnd(18)} → ${printzUrl} (public)`));
});

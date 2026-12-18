/**
 * Routes for /kpis (products/api-specification.md, Control Tower).
 *
 * Routes only translate HTTP to service calls; the logic lives in {@link KpiService}.
 *
 * @module routes/kpis
 */
import { Router } from 'express';
import { kpiService } from '../services/index.js';
import { parsePeriod } from '../lib/period.js';

/** Router mounted at `/kpis`. */
export const kpisRouter = Router();

/**
 * `GET /kpis` - the KPI overview of a period, by default the last 12 weeks, the same period as `GET /trends`.
 *
 * @example
 * // Request
 * GET /kpis?from=2026-11-16&to=2026-11-29
 * // Response 200
 * { "data": [{ "name": "ON_TIME_PERCENTAGE", "value": 91.7, "status": "WARNING" }] }
 */
kpisRouter.get('/', async (req, res) => {
  res.json({ data: await kpiService.listKpis(parsePeriod(req.query)) });
});

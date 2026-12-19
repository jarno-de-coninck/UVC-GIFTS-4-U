/**
 * Routes for /partner-performance (products/api-specification.md, Control Tower).
 *
 * Routes only translate HTTP to service calls; the logic lives in {@link PartnerPerformanceService}.
 *
 * @module routes/partnerPerformance
 */
import { Router } from 'express';
import { partnerPerformanceService } from '../services/index.js';
import { parsePeriod } from '../lib/period.js';

/** Router mounted at `/partner-performance`. */
export const partnerPerformanceRouter = Router();

/**
 * `GET /partner-performance` - the delays and errors per company in a period, by default the last 12 weeks, the same period as `GET /trends`.
 *
 * @example
 * // Request
 * GET /partner-performance?from=2026-11-16&to=2026-11-29
 * // Response 200, always with all four companies
 * { "data": [{ "partner": "WAREHOUSE", "delays": 0, "errors": 3 }, { "partner": "PRINTZ", "delays": 2, "errors": 1 }] }
 */
partnerPerformanceRouter.get('/', async (req, res) => {
  res.json({ data: await partnerPerformanceService.listPerformance(parsePeriod(req.query)) });
});

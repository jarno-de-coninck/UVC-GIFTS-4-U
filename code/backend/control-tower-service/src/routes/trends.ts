/**
 * Routes for /trends (products/api-specification.md, Control Tower).
 *
 * Routes only translate HTTP to service calls; the logic lives in {@link TrendService}.
 *
 * @module routes/trends
 */
import { Router } from 'express';
import { trendService } from '../services/index.js';
import { parsePeriod } from '../lib/period.js';

/** Router mounted at `/trends`. */
export const trendsRouter = Router();

/**
 * `GET /trends` - the numbers per week of a period, by default the last 12 weeks.
 *
 * @example
 * // Request
 * GET /trends?from=2026-11-16&to=2026-11-29
 * // Response 200
 * { "data": [{ "week_start_date": "2026-11-16", "order_count": 3 }, { "week_start_date": "2026-11-23", "order_count": 5 }] }
 */
trendsRouter.get('/', async (req, res) => {
  res.json({ data: await trendService.listTrends(parsePeriod(req.query)) });
});

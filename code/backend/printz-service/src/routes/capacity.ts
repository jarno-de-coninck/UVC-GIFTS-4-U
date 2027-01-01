/**
 * The capacity endpoints of the PRINTZ API (products/api-specification.md):
 * they show and set how many print jobs PRINTZ can print per day (US-PZ-06).
 *
 * @module routes/capacity
 */
import { Router } from 'express';
import type { PrismaClient } from '../generated/prisma/client.js';
import { CapacityDate, SetCapacityRequest, listDailyCapacity, setDailyCapacity } from '../capacity/dailyCapacity.js';

/**
 * Creates the router for `/capacity`.
 *
 * The database is injected so tests can use their own test database.
 * Express 4 does not catch errors of async handlers, so each handler passes
 * them to `next()`; otherwise a database error would crash the service.
 *
 * @param db - Prisma client of the PRINTZ database.
 */
export function createCapacityRouter(db: PrismaClient): Router {
  const router = Router();

  /**
   * `GET /capacity` - the capacity of today and the coming days, earliest
   * first, with the number of print jobs planned on each day (US-PZ-06).
   *
   * @example
   * // Response 200
   * [{ "capacity_date": "2026-12-15", "max_jobs_per_day": 50, "planned_jobs": 12,
   *    "updated_at": "2026-12-10T09:00:00.000Z" }]
   */
  router.get('/capacity', async (_req, res, next) => {
    try {
      res.json(await listDailyCapacity(db));
    } catch (error) {
      next(error);
    }
  });

  /**
   * `PUT /capacity/{capacity_date}` - sets how many print jobs PRINTZ can print
   * on a day (US-PZ-06 AC1). New print jobs are planned with it; jobs that are
   * already planned on the day keep their date. `200` with the capacity, `400`
   * for an invalid date or body.
   *
   * @example
   * // Request
   * PUT /capacity/2026-12-15
   * { "max_jobs_per_day": 20 }
   * // Response 200
   * { "capacity_date": "2026-12-15", "max_jobs_per_day": 20, "planned_jobs": 12,
   *   "updated_at": "2026-12-10T09:05:00.000Z" }
   * // Response 400
   * { "error": { "code": "VALIDATION_FAILED", "message": "max_jobs_per_day: Too small: expected number to be >=0" } }
   */
  router.put('/capacity/:capacityDate', async (req, res, next) => {
    const date = CapacityDate.safeParse(req.params.capacityDate);
    if (!date.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_FAILED', message: `capacity_date: ${req.params.capacityDate} is not a date as YYYY-MM-DD` },
      });
      return;
    }
    const request = SetCapacityRequest.safeParse(req.body);
    if (!request.success) {
      const [issue] = request.error.issues;
      res.status(400).json({
        error: { code: 'VALIDATION_FAILED', message: `${issue?.path.join('.') || 'body'}: ${issue?.message}` },
      });
      return;
    }

    try {
      res.json(await setDailyCapacity(db, date.data, request.data));
    } catch (error) {
      next(error);
    }
  });

  return router;
}

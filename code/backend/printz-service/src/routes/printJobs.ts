/**
 * The print job endpoints of the PRINTZ API (products/api-specification.md).
 *
 * @module routes/printJobs
 */
import { Router } from 'express';
import type { PrismaClient } from '../generated/prisma/client.js';
import { advancePrintJob } from '../printJobs/advancePrintJob.js';
import { toPrintJobResource } from '../printJobs/printJobResource.js';
import { findPrintJob, listPrintQueue } from '../printJobs/printQueue.js';

/**
 * Creates the router for `/print-jobs`.
 *
 * The database is injected so tests can use their own test database.
 * Express 4 does not catch errors of async handlers, so each handler passes
 * them to `next()`; otherwise a database error would crash the service.
 *
 * @param db - Prisma client of the PRINTZ database.
 */
export function createPrintJobsRouter(db: PrismaClient): Router {
  const router = Router();

  /**
   * `GET /print-jobs` - the print queue: every print job, B2B first and then
   * in order of arrival (US-PZ-04).
   */
  router.get('/print-jobs', async (_req, res, next) => {
    try {
      res.json((await listPrintQueue(db)).map(toPrintJobResource));
    } catch (error) {
      next(error);
    }
  });

  /** `GET /print-jobs/:printJobId` - one print job, `404` for an unknown job. */
  router.get('/print-jobs/:printJobId', async (req, res, next) => {
    const { printJobId } = req.params;

    try {
      const job = await findPrintJob(db, printJobId);
      if (!job) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: `Print job ${printJobId} does not exist` } });
        return;
      }
      res.json(toPrintJobResource(job));
    } catch (error) {
      next(error);
    }
  });

  /**
   * `POST /print-jobs/:printJobId/advance` - moves the job to its next status,
   * writes the event to the outbox and returns the job. `404` for an unknown
   * job and `409` for a job that cannot be advanced.
   */
  router.post('/print-jobs/:printJobId/advance', async (req, res, next) => {
    const { printJobId } = req.params;

    try {
      const result = await advancePrintJob(db, printJobId);

      if (result.outcome === 'NOT_FOUND') {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: `Print job ${printJobId} does not exist` } });
        return;
      }
      if (result.outcome === 'CANNOT_ADVANCE') {
        res.status(409).json({
          error: { code: 'CONFLICT', message: `Print job ${printJobId} is ${result.status} and cannot be advanced` },
        });
        return;
      }

      res.json(toPrintJobResource(result.job));
    } catch (error) {
      next(error);
    }
  });

  return router;
}

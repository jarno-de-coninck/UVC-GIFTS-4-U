/**
 * The print job endpoints of the PRINTZ API (products/api-specification.md).
 *
 * @module routes/printJobs
 */
import { Router } from 'express';
import type { PrismaClient } from '../generated/prisma/client.js';
import { PaginationQuery } from '../lib/pagination.js';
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
   * `GET /print-jobs?page=1&page_size=25` - one page of the print queue: every
   * print job, B2B first and then in order of arrival (US-PZ-04), in the list
   * format of the API spec. `400` for an invalid `page` or `page_size`.
   */
  router.get('/print-jobs', async (req, res, next) => {
    const pagination = PaginationQuery.safeParse(req.query);
    if (!pagination.success) {
      res.status(400).json({ error: { code: 'VALIDATION_FAILED', message: pagination.error.issues[0]?.message } });
      return;
    }

    try {
      const queue = await listPrintQueue(db, pagination.data);
      res.json({ ...queue, data: queue.data.map(toPrintJobResource) });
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

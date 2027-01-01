/**
 * The print job endpoints of the PRINTZ API (products/api-specification.md).
 *
 * @module routes/printJobs
 */
import { Router } from 'express';
import type { PrintJobStatus, PrismaClient } from '../generated/prisma/client.js';
import { PaginationQuery } from '../lib/pagination.js';
import { advancePrintJob } from '../printJobs/advancePrintJob.js';
import { printAgain } from '../printJobs/printAgain.js';
import { toPrintJobResource } from '../printJobs/printJobResource.js';
import { findPrintJob, listPrintQueue } from '../printJobs/printQueue.js';

/**
 * Why a print job cannot be advanced, for the 409 (US-PZ-02 AC4). A job that
 * is printing or printed can be advanced, so then another request moved it at
 * the same moment, e.g. a double click.
 *
 * @param printJobId - The print job that was not advanced.
 * @param status - Its status now.
 */
function conflictMessage(printJobId: string, status: PrintJobStatus): string {
  switch (status) {
    case 'WAITING_FOR_BLANKS':
      return `Print job ${printJobId} is still waiting for its blanks, so it cannot be printed yet`;
    case 'READY_TO_SHIP':
      return `Print job ${printJobId} is already ready to ship, so it has no next status`;
    case 'FAILED':
      return `Print job ${printJobId} failed, so it has to be put back in the queue with print-again first`;
    default:
      return `Print job ${printJobId} was just moved to ${status} by another request`;
  }
}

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
   * job and `409` for a job that cannot be advanced, see {@link conflictMessage},
   * or that cannot start or finish printing because the printer is broken down (US-PZ-09 AC3).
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
          error: { code: 'CONFLICT', message: conflictMessage(printJobId, result.status) },
        });
        return;
      }

      if (result.outcome === 'MACHINE_BROKEN_DOWN') {
        res.status(409).json({
          error: {
            code: 'CONFLICT',
            message: `The printer is broken down, so print job ${printJobId} cannot be printed until the repair is confirmed`,
          },
        });
        return;
      }

      res.json(toPrintJobResource(result.job));
    } catch (error) {
      next(error);
    }
  });

  /**
   * `POST /print-jobs/:printJobId/print-again` - puts a `FAILED` job back in
   * the queue as a new attempt and returns the job (US-PZ-10 AC3). `404` for
   * an unknown job and `409` for a job that did not fail.
   *
   * @example
   * // Request
   * POST /print-jobs/3f2a8c1e-9b4d-4e7f-a6c5-2d1b0e9f8a7c/print-again
   * // Response 200
   * { "print_job_id": "3f2a8c1e-9b4d-4e7f-a6c5-2d1b0e9f8a7c", "status": "QUEUED", ... }
   * // Response 409
   * { "error": { "code": "CONFLICT", "message": "Print job 3f2a8c1e-... is PRINTING, so it did not fail and cannot be printed again" } }
   */
  router.post('/print-jobs/:printJobId/print-again', async (req, res, next) => {
    const { printJobId } = req.params;

    try {
      const result = await printAgain(db, printJobId);

      if (result.outcome === 'NOT_FOUND') {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: `Print job ${printJobId} does not exist` } });
        return;
      }
      if (result.outcome === 'NOT_FAILED') {
        res.status(409).json({
          error: {
            code: 'CONFLICT',
            message: `Print job ${printJobId} is ${result.status}, so it did not fail and cannot be printed again`,
          },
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

/**
 * The print job endpoints of the PRINTZ API (products/api-specification.md).
 *
 * @module routes/printJobs
 */
import { Router } from 'express';
import type { PrintJobStatus, PrismaClient } from '../generated/prisma/client.js';
import { advancePrintJob } from '../printJobs/advancePrintJob.js';
import { toPrintJobResource } from '../printJobs/printJobResource.js';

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
   * `POST /print-jobs/:printJobId/advance` - moves the job to its next status,
   * writes the event to the outbox and returns the job. `404` for an unknown
   * job and `409` for a job that cannot be advanced, see {@link conflictMessage}.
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

      res.json(toPrintJobResource(result.job));
    } catch (error) {
      next(error);
    }
  });

  return router;
}

/**
 * The scenario endpoints of the PRINTZ API (products/api-specification.md):
 * they simulate a problem at PRINTZ for the demo, and show and end a machine breakdown.
 *
 * @module routes/scenarios
 */
import { Router, type Response } from 'express';
import type { z } from 'zod';
import type { PrismaClient } from '../generated/prisma/client.js';
import { MachineBreakdownRequest, simulateMachineBreakdown } from '../scenarios/machineBreakdown.js';
import { confirmMachineRepair, getMachineState } from '../scenarios/machineRepair.js';
import { PrintFailedRequest, simulatePrintFailed } from '../scenarios/printFailed.js';

/**
 * Sends `400 VALIDATION_FAILED` with the first problem of an invalid body,
 * e.g. "reason: Too small: expected string to have >=1 characters".
 *
 * @param res - The response to send it on.
 * @param error - The zod error of the body.
 */
function sendValidationFailed(res: Response, error: z.ZodError): void {
  const [issue] = error.issues;
  res.status(400).json({
    error: { code: 'VALIDATION_FAILED', message: `${issue?.path.join('.') || 'body'}: ${issue?.message}` },
  });
}

/**
 * Creates the router for `/scenarios`, `/print-jobs/{print_job_id}/scenarios` and `/machine`.
 *
 * The database is injected so tests can use their own test database.
 * Express 4 does not catch errors of async handlers, so each handler passes
 * them to `next()`; otherwise a database error would crash the service.
 *
 * @param db - Prisma client of the PRINTZ database.
 */
export function createScenariosRouter(db: PrismaClient): Router {
  const router = Router();

  /**
   * `POST /scenarios/machine-breakdown` - delays every job the machine still
   * has to print and writes a `print.delayed` per job to the outbox (US-PZ-09).
   * `202` with the affected order ids: the events are published by the outbox
   * relay right after. `400` for an invalid body. The printer stays broken
   * down until the repair is confirmed with `POST /machine/repair`.
   *
   * @example
   * // Request
   * POST /scenarios/machine-breakdown
   * { "reason": "Print head of printer 2 broke down", "delay_hours": 24 }
   * // Response 202
   * { "affected_order_ids": ["8e7d6c5b-4a39-4281-9f0e-1d2c3b4a5f6e"] }
   * // Response 400
   * { "error": { "code": "VALIDATION_FAILED", "message": "delay_hours: Too small: expected number to be >=1" } }
   */
  router.post('/scenarios/machine-breakdown', async (req, res, next) => {
    const request = MachineBreakdownRequest.safeParse(req.body);
    if (!request.success) {
      sendValidationFailed(res, request.error);
      return;
    }

    try {
      res.status(202).json(await simulateMachineBreakdown(db, request.data));
    } catch (error) {
      next(error);
    }
  });

  /**
   * `POST /print-jobs/{print_job_id}/scenarios/print-failed` - marks a printing
   * job as `FAILED` and writes a `print.failed` to the outbox (US-PZ-10).
   * `202` with the order id, `404` for an unknown job, `409` when the job is
   * not printing, `400` for an invalid body.
   *
   * @example
   * // Request
   * POST /print-jobs/3f2a8c1e-9b4d-4e7f-a6c5-2d1b0e9f8a7c/scenarios/print-failed
   * { "reason": "The photo is printed blurry" }
   * // Response 202
   * { "affected_order_ids": ["8e7d6c5b-4a39-4281-9f0e-1d2c3b4a5f6e"] }
   * // Response 409
   * { "error": { "code": "CONFLICT", "message": "Print job 3f2a8c1e-... is QUEUED, so it is not printing and cannot fail" } }
   */
  router.post('/print-jobs/:printJobId/scenarios/print-failed', async (req, res, next) => {
    const request = PrintFailedRequest.safeParse(req.body);
    if (!request.success) {
      sendValidationFailed(res, request.error);
      return;
    }

    const { printJobId } = req.params;
    try {
      const failed = await simulatePrintFailed(db, printJobId, request.data);

      if (failed.outcome === 'NOT_FOUND') {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: `Print job ${printJobId} does not exist` } });
        return;
      }
      if (failed.outcome === 'NOT_PRINTING') {
        res.status(409).json({
          error: {
            code: 'CONFLICT',
            message: `Print job ${printJobId} is ${failed.status}, so it is not printing and cannot fail`,
          },
        });
        return;
      }
      res.status(202).json(failed.result);
    } catch (error) {
      next(error);
    }
  });

  /**
   * `GET /machine` - whether the printer is working or broken down, with the
   * reason and the expected repair time (US-PZ-09 AC3).
   *
   * @example
   * // Response 200
   * { "status": "BROKEN_DOWN", "reason": "Print head of printer 2 broke down",
   *   "broke_down_at": "2026-12-15T09:00:00.000Z", "expected_repair_at": "2026-12-16T09:00:00.000Z" }
   * // Response 200
   * { "status": "WORKING" }
   */
  router.get('/machine', async (_req, res, next) => {
    try {
      res.json(await getMachineState(db));
    } catch (error) {
      next(error);
    }
  });

  /**
   * `POST /machine/repair` - confirms the repair, so printing continues
   * (US-PZ-09 AC3). `200` with the state of the printer, `409` when it is not
   * broken down.
   *
   * @example
   * // Response 200
   * { "status": "WORKING" }
   * // Response 409
   * { "error": { "code": "CONFLICT", "message": "The printer is not broken down, so there is no repair to confirm" } }
   */
  router.post('/machine/repair', async (_req, res, next) => {
    try {
      const repair = await confirmMachineRepair(db);

      if (repair.outcome === 'NOT_BROKEN_DOWN') {
        res.status(409).json({
          error: { code: 'CONFLICT', message: 'The printer is not broken down, so there is no repair to confirm' },
        });
        return;
      }
      res.json(repair.machine);
    } catch (error) {
      next(error);
    }
  });

  return router;
}

/**
 * The scenario endpoints of the PRINTZ API (products/api-specification.md):
 * they simulate a problem at PRINTZ for the demo.
 *
 * @module routes/scenarios
 */
import { Router } from 'express';
import type { PrismaClient } from '../generated/prisma/client.js';
import { MachineBreakdownRequest, simulateMachineBreakdown } from '../scenarios/machineBreakdown.js';

/**
 * Creates the router for `/scenarios`.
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
   * relay right after. `400` for an invalid body.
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
      const [issue] = request.error.issues;
      res.status(400).json({
        error: { code: 'VALIDATION_FAILED', message: `${issue?.path.join('.') || 'body'}: ${issue?.message}` },
      });
      return;
    }

    try {
      res.status(202).json(await simulateMachineBreakdown(db, request.data));
    } catch (error) {
      next(error);
    }
  });

  return router;
}

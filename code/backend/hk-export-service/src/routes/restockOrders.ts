/**
 * The restock order endpoints of the HK API (products/api-specification.md).
 *
 * @module routes/restockOrders
 */
import { Router } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../generated/prisma/client.js';
import { subscribe } from '../lib/live.js';
import { ProblemDimension } from '../messaging/schemas.js';
import { delayRestockOrder } from '../restock/delayRestockOrder.js';
import { dispatchRestockOrder } from '../restock/dispatchRestockOrder.js';
import { toRestockOrderResource } from '../restock/restockOrderResource.js';

/** `page` and `page_size` of a list request; the API specification's example uses 25 per page. */
const ListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).default(25),
});

/** The body of a dispatch: a whole number of at least 1 (API specification). */
const DispatchBody = z.object({
  quantity_dispatched: z.int().min(1),
});

/**
 * The body of a delay (API specification). `delay_days` of at least 1, so the
 * new date is always later than the current expected date (US-HK-07 AC3).
 */
const DelayBody = z.object({
  reason: z.string().trim().min(1),
  problem_dimension: ProblemDimension,
  delay_days: z.int().min(1, { error: 'delay_days must be 1 or more: a delay can only move the delivery date later' }),
});

/**
 * Creates the router for `/restock-orders`.
 *
 * The database is injected so tests can use their own test database.
 * Express 4 does not catch errors of async handlers, so each handler passes
 * them to `next()`; otherwise a database error would crash the service.
 *
 * @param db - Prisma client of the HK database.
 */
export function createRestockOrdersRouter(db: PrismaClient): Router {
  const router = Router();

  /**
   * `GET /restock-orders` - all restock orders, newest first, in pages:
   * `{ data, page, page_size, total }`. An invalid `page` or `page_size` gives `400`.
   */
  router.get('/restock-orders', async (req, res, next) => {
    const query = ListQuery.safeParse(req.query);
    if (!query.success) {
      res.status(400).json({ error: { code: 'VALIDATION_FAILED', message: z.prettifyError(query.error) } });
      return;
    }

    const { page, page_size: pageSize } = query.data;
    try {
      const [orders, total] = await Promise.all([
        db.supplierRestockOrder.findMany({
          include: { dispatchExceptions: true },
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        db.supplierRestockOrder.count(),
      ]);

      res.json({ data: orders.map(toRestockOrderResource), page, page_size: pageSize, total });
    } catch (error) {
      next(error);
    }
  });

  /** `GET /restock-orders/stream` - Server-Sent Events: one message every time a restock order changed. */
  router.get('/restock-orders/stream', (_req, res) => subscribe(res));

  /**
   * `GET /restock-orders/:restockOrderId` - one restock order with its exceptions, or `404`.
   * Must stay below `/stream`, or "stream" is read as a restock order id.
   */
  router.get('/restock-orders/:restockOrderId', async (req, res, next) => {
    const { restockOrderId } = req.params;

    try {
      const order = await db.supplierRestockOrder.findUnique({
        where: { restockOrderId },
        include: { dispatchExceptions: true },
      });

      if (!order) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: `Restock order ${restockOrderId} does not exist` } });
        return;
      }

      res.json(toRestockOrderResource(order));
    } catch (error) {
      next(error);
    }
  });

  /**
   * `POST /restock-orders/:restockOrderId/dispatch` with `quantity_dispatched` -
   * dispatches the order and returns it. `400` for a missing or invalid
   * quantity, `404` for an unknown order, `409` for an order that is already
   * fully dispatched and `422` for more than is still open.
   */
  router.post('/restock-orders/:restockOrderId/dispatch', async (req, res, next) => {
    const { restockOrderId } = req.params;

    const body = DispatchBody.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: { code: 'VALIDATION_FAILED', message: z.prettifyError(body.error) } });
      return;
    }

    try {
      const result = await dispatchRestockOrder(db, restockOrderId, body.data.quantity_dispatched);

      if (result.outcome === 'NOT_FOUND') {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: `Restock order ${restockOrderId} does not exist` } });
        return;
      }
      if (result.outcome === 'ALREADY_DISPATCHED') {
        res.status(409).json({ error: { code: 'CONFLICT', message: `Restock order ${restockOrderId} is already fully dispatched` } });
        return;
      }
      if (result.outcome === 'TOO_MANY') {
        // The message of the dispatch use case (E2)
        res.status(422).json({ error: { code: 'BUSINESS_RULE_VIOLATED', message: `You can dispatch at most ${result.open} items.` } });
        return;
      }

      res.json(toRestockOrderResource(result.order));
    } catch (error) {
      next(error);
    }
  });

  /**
   * `POST /restock-orders/:restockOrderId/scenarios/delay` with `reason`,
   * `problem_dimension` and `delay_days` - saves the delay and returns `202`
   * with the order. `400` for a missing or invalid field, `404` for an
   * unknown order and `409` for an order that is already fully dispatched.
   */
  router.post('/restock-orders/:restockOrderId/scenarios/delay', async (req, res, next) => {
    const { restockOrderId } = req.params;

    const body = DelayBody.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: { code: 'VALIDATION_FAILED', message: z.prettifyError(body.error) } });
      return;
    }
    const { reason, problem_dimension: problemDimension, delay_days: delayDays } = body.data;

    try {
      const result = await delayRestockOrder(db, restockOrderId, { reason, problemDimension, delayDays });

      if (result.outcome === 'NOT_FOUND') {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: `Restock order ${restockOrderId} does not exist` } });
        return;
      }
      if (result.outcome === 'ALREADY_DISPATCHED') {
        res.status(409).json({
          error: { code: 'CONFLICT', message: `Restock order ${restockOrderId} is already fully dispatched and cannot be delayed` },
        });
        return;
      }

      res.status(202).json(toRestockOrderResource(result.order));
    } catch (error) {
      next(error);
    }
  });

  return router;
}

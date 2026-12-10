/**
 * The restock order endpoints of the HK API (products/api-specification.md).
 *
 * @module routes/restockOrders
 */
import { Router } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../generated/prisma/client.js';
import { delayRestockOrder } from '../restock/delayRestockOrder.js';
import { dispatchRestockOrder } from '../restock/dispatchRestockOrder.js';
import { toRestockOrderResource } from '../restock/restockOrderResource.js';

/** `page` and `page_size` of a list request; the API specification's example uses 25 per page. */
const ListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).default(25),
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

  /** `GET /restock-orders/:restockOrderId` - one restock order with its exceptions, or `404`. */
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
   * dispatches the order and returns it, `404` for an unknown order or `409`
   * for an order that is already fully dispatched.
   */
  router.post('/restock-orders/:restockOrderId/dispatch', async (req, res, next) => {
    const { restockOrderId } = req.params;

    try {
      const result = await dispatchRestockOrder(db, restockOrderId, req.body.quantity_dispatched);

      if (result.outcome === 'NOT_FOUND') {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: `Restock order ${restockOrderId} does not exist` } });
        return;
      }
      if (result.outcome === 'ALREADY_DISPATCHED') {
        res.status(409).json({ error: { code: 'CONFLICT', message: `Restock order ${restockOrderId} is already fully dispatched` } });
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
   * with the order, or `404` for an unknown order.
   */
  router.post('/restock-orders/:restockOrderId/scenarios/delay', async (req, res, next) => {
    const { restockOrderId } = req.params;
    const { reason, problem_dimension: problemDimension, delay_days: delayDays } = req.body;

    try {
      const result = await delayRestockOrder(db, restockOrderId, { reason, problemDimension, delayDays });

      if (result.outcome === 'NOT_FOUND') {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: `Restock order ${restockOrderId} does not exist` } });
        return;
      }

      res.status(202).json(toRestockOrderResource(result.order));
    } catch (error) {
      next(error);
    }
  });

  return router;
}

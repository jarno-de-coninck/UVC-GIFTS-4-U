/**
 * Routes for /orders (products/api-specification.md, Control Tower).
 *
 * Routes only translate HTTP to service calls; the logic lives in {@link OrderService}.
 *
 * @module routes/orders
 */
import { Router } from 'express';
import { orderService } from '../services/index.js';
import { parsePagination } from '../lib/pagination.js';
import { subscribe } from '../lib/live.js';

/** Router mounted at `/orders`. */
export const ordersRouter = Router();

/**
 * `GET /orders` - one page of the orders for the overview.
 *
 * @example
 * // Request
 * GET /orders?page=1&page_size=25
 * // Response 200
 * { "data": [{ "order_id": "a3b1e6d0-…", "order_number": "G4U-2026-000123" }], "page": 1, "page_size": 25, "total": 1 }
 */
ordersRouter.get('/', async (req, res) => {
  res.json(await orderService.listOrders(parsePagination(req.query)));
});

/** `GET /orders/stream` - Server-Sent Events: one message every time an order changed. */
ordersRouter.get('/stream', (_req, res) => subscribe(res));

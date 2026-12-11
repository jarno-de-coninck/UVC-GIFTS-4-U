/**
 * Routes for /restock-orders (products/api-specification.md, Control Tower).
 *
 * Routes only translate HTTP to service calls; the logic lives in {@link RestockService}.
 *
 * @module routes/restockOrders
 */
import { Router } from 'express';
import { restockService } from '../services/index.js';
import { parsePagination } from '../lib/pagination.js';

/** Router mounted at `/restock-orders`. */
export const restockOrdersRouter = Router();

/**
 * `GET /restock-orders` - one page of the open restock orders at Hong Kong Novelty Goods, with their delay (US-CT-24 AC6).
 *
 * @example
 * // Request
 * GET /restock-orders?page=1&page_size=25
 * // Response 200
 * { "data": [{ "restock_order_id": "8d3f2b1a-…", "sku": "MUG-WHT-330ML-001", "quantity_ordered": 500, "status": "IN_TRANSIT", "expected_delivery_date": "2026-12-17T12:00:00.000Z", "delay_reason": "Stuck in customs", "last_updated_at": "2026-12-05T09:00:00.000Z" }], "page": 1, "page_size": 25, "total": 1 }
 */
restockOrdersRouter.get('/', async (req, res) => {
  res.json(await restockService.listOpenRestockOrders(parsePagination(req.query)));
});

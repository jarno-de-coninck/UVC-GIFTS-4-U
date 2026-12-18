/**
 * Routes for /stock (products/api-specification.md, Control Tower).
 *
 * Routes only translate HTTP to service calls; the logic lives in {@link StockService}.
 *
 * @module routes/stock
 */
import { Router } from 'express';
import { orderService, stockService } from '../services/index.js';
import { parsePagination } from '../lib/pagination.js';

/** Router mounted at `/stock`. */
export const stockRouter = Router();

/**
 * `GET /stock` - one page of the last known stock per SKU, with whether it is a stock risk.
 *
 * @example
 * // Request
 * GET /stock?page=1&page_size=25
 * // Response 200
 * { "data": [{ "sku": "MUG-WHT-330ML-001", "product_name": "Printed mug", "current_stock": 48, "reorder_point": 20, "is_stock_risk": false }], "page": 1, "page_size": 25, "total": 1 }
 */
stockRouter.get('/', async (req, res) => {
  res.json(await stockService.listStock(parsePagination(req.query)));
});

/**
 * `GET /stock/:sku/affected-orders` - one page of the open orders that wait for this SKU (US-CT-23):
 * orders with an item of this SKU that have no stock reserved yet, so still ORDER_RECEIVED.
 * B2B orders come first, then B2C (US-CT-23 AC3). An SKU without such orders gives an empty list.
 *
 * @example
 * // Request
 * GET /stock/MUG-WHT-330ML-001/affected-orders
 * // Response 200
 * { "data": [{ "order_id": "a3b1e6d0-…", "order_number": "G4U-2026-000123", "current_status": "ORDER_RECEIVED" }], "page": 1, "page_size": 25, "total": 1 }
 */
stockRouter.get('/:sku/affected-orders', async (req, res) => {
  res.json(await orderService.listOrders(parsePagination(req.query), { status: 'ORDER_RECEIVED', sku: req.params.sku }));
});

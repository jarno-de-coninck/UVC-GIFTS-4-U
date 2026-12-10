/**
 * Routes for /stock (products/api-specification.md, Control Tower).
 *
 * Routes only translate HTTP to service calls; the logic lives in {@link StockService}.
 *
 * @module routes/stock
 */
import { Router } from 'express';
import { stockService } from '../services/index.js';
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

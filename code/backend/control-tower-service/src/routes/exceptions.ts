/**
 * Routes for /exceptions (products/api-specification.md, Control Tower).
 *
 * Routes only translate HTTP to service calls; the logic lives in {@link ExceptionService}.
 *
 * @module routes/exceptions
 */
import { Router } from 'express';
import { exceptionService } from '../services/index.js';
import { parsePagination } from '../lib/pagination.js';
import { parseExceptionFilters } from '../lib/exceptionRequest.js';

/** Router mounted at `/exceptions`. */
export const exceptionsRouter = Router();

/**
 * `GET /exceptions` - one page of the issues of all orders, newest first (US-CT-31 AC5).
 * `?follow_up_status=OPEN` shows only the issues with that status.
 *
 * @example
 * // Request
 * GET /exceptions?follow_up_status=OPEN&page=1&page_size=25
 * // Response 200
 * { "data": [{ "exception_id": "5d2f…", "order_id": "a3b1e6d0-…", "order_number": "G4U-2026-000123", "exception_type": "CUSTOMS_DELAY", "reason": "Stuck in customs", "follow_up_status": "OPEN", "responsible_partner": "DHL", "revised_delivery_date": "2026-12-22T17:00:00.000Z", "sku": null, "expected_restock_date": null, "created_at": "2026-12-18T14:00:00.000Z" }], "page": 1, "page_size": 25, "total": 1 }
 * // Response 400
 * { "error": { "code": "VALIDATION_FAILED", "message": "follow_up_status must be one of OPEN, IN_PROGRESS, RESOLVED." } }
 */
exceptionsRouter.get('/', async (req, res) => {
  res.json(await exceptionService.listExceptions(parsePagination(req.query), parseExceptionFilters(req.query)));
});

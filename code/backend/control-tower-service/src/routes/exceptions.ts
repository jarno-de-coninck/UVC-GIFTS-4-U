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
import { parseExceptionFilters, parseExceptionRequest } from '../lib/exceptionRequest.js';

/** Router mounted at `/exceptions`. */
export const exceptionsRouter = Router();

/**
 * `GET /exceptions` - one page of the issues of all orders, newest first (US-CT-31 AC5).
 * `?follow_up_status=OPEN,IN_PROGRESS` shows only the issues with one of those statuses,
 * `?open_orders=true` only those of the open orders of the overview.
 *
 * @example
 * // Request
 * GET /exceptions?follow_up_status=OPEN,IN_PROGRESS&open_orders=true&page=1&page_size=25
 * // Response 200
 * { "data": [{ "exception_id": "5d2f…", "order_id": "a3b1e6d0-…", "order_number": "G4U-2026-000123", "exception_type": "CUSTOMS_DELAY", "reason": "Stuck in customs", "follow_up_status": "OPEN", "assigned_to": null, "responsible_partner": "DHL", "revised_delivery_date": "2026-12-22T17:00:00.000Z", "sku": null, "expected_restock_date": null, "created_at": "2026-12-18T14:00:00.000Z" }], "page": 1, "page_size": 25, "total": 1 }
 * // Response 400
 * { "error": { "code": "VALIDATION_FAILED", "message": "follow_up_status must be one or more of OPEN, IN_PROGRESS, RESOLVED." } }
 */
exceptionsRouter.get('/', async (req, res) => {
  res.json(await exceptionService.listExceptions(parsePagination(req.query), parseExceptionFilters(req.query)));
});

/**
 * `PATCH /exceptions/:exceptionId` - assigns an issue or changes its follow-up status (US-CT-31 AC1, AC3, AC4).
 * A field that is left out stays the same; `"assigned_to": null` removes the assignee.
 *
 * @example
 * // Request
 * PATCH /exceptions/5d2f1a3b-6c7d-4e8f-9a0b-1c2d3e4f5a6b
 * { "assigned_to": "Fiona", "follow_up_status": "IN_PROGRESS" }
 * // Response 200
 * { "exception_id": "5d2f…", "order_number": "G4U-2026-000123", "assigned_to": "Fiona", "follow_up_status": "IN_PROGRESS" }
 * // Response 400
 * { "error": { "code": "VALIDATION_FAILED", "message": "follow_up_status: Invalid option: expected one of \"OPEN\"|\"IN_PROGRESS\"|\"RESOLVED\"" } }
 * // Response 404
 * { "error": { "code": "NOT_FOUND", "message": "Exception … not found." } }
 */
exceptionsRouter.patch('/:exceptionId', async (req, res) => {
  res.json(await exceptionService.updateException(req.params.exceptionId, parseExceptionRequest(req.body)));
});

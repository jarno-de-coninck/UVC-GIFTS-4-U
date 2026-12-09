/**
 * Routes for /actions (products/api-specification.md, Control Tower).
 *
 * Routes only translate HTTP to service calls; the logic lives in {@link ActionService}.
 *
 * @module routes/actions
 */
import { Router } from 'express';
import { actionService } from '../services/index.js';
import { parseActionRequest } from '../lib/actionRequest.js';

/** Router mounted at `/actions`. */
export const actionsRouter = Router();

/**
 * `POST /actions` - starts an action at a partner. 202 Accepted: the command is saved and sent to the partner shortly.
 *
 * @example
 * // Request
 * POST /actions
 * { "action_type": "REPRINT", "order_id": "a3b1e6d0-…", "order_item_id": "9b8c7d6e-…", "quantity": 1, "reason": "Print is blurry" }
 * // Response 202
 * { "action_id": "0c1d2e3f-…", "order_id": "a3b1e6d0-…", "partner": "WAREHOUSE", "action_type": "REPRINT", "status": "REQUESTED", "notes": "Print is blurry", "triggered_at": "2026-12-09T15:00:00.000Z" }
 * // Response 400
 * { "error": { "code": "VALIDATION_FAILED", "message": "order_item_id: Invalid UUID" } }
 * // Response 404
 * { "error": { "code": "NOT_FOUND", "message": "Order item … of order … not found." } }
 */
actionsRouter.post('/', async (req, res) => {
  res.status(202).json(await actionService.startAction(parseActionRequest(req.body)));
});

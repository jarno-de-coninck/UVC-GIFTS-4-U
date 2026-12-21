/**
 * Routes for /orders (products/api-specification.md, Control Tower).
 *
 * Routes only translate HTTP to service calls; the logic lives in {@link OrderService} and {@link EventService}.
 *
 * @module routes/orders
 */
import { Router } from 'express';
import { eventService, orderService } from '../services/index.js';
import { parsePagination } from '../lib/pagination.js';
import { parseOrderFilters } from '../lib/orderFilters.js';
import { parsePriorityRequest } from '../lib/priorityRequest.js';
import { parseNotesRequest } from '../lib/notesRequest.js';
import { parseFlagRequest } from '../lib/flagRequest.js';
import { parseMessageRequest } from '../lib/messageRequest.js';
import { subscribe } from '../lib/live.js';

/** Router mounted at `/orders`. */
export const ordersRouter = Router();

/**
 * `GET /orders` - one page of the open orders for the overview: every order that is not delivered,
 * and delivered orders with a return that has no outcome yet (US-CT-11 AC8) or a flag (US-CT-25 AC1).
 * Priority orders come first, then the earliest promised delivery date.
 * `?status=` shows only the open orders with that status.
 *
 * @example
 * // Request
 * GET /orders?status=PRINTING&page=1&page_size=25
 * // Response 200
 * { "data": [{ "order_id": "a3b1e6d0-…", "order_number": "G4U-2026-000123", "current_status": "PRINTING" }], "page": 1, "page_size": 25, "total": 1 }
 * // Response 400
 * { "error": { "code": "VALIDATION_FAILED", "message": "status must be one of ORDER_RECEIVED, …" } }
 */
ordersRouter.get('/', async (req, res) => {
  res.json(await orderService.listOrders(parsePagination(req.query), parseOrderFilters(req.query)));
});

/** `GET /orders/stream` - Server-Sent Events: one message every time an order changed. */
ordersRouter.get('/stream', (_req, res) => subscribe(res));

/**
 * `GET /orders/:orderId` - one order. Must stay below `/stream`, or "stream" is read as an order id.
 *
 * @example
 * // Request
 * GET /orders/a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21
 * // Response 200
 * { "order_id": "a3b1e6d0-…", "order_number": "G4U-2026-000123", "current_status": "PRINTING" }
 * // Response 404
 * { "error": { "code": "NOT_FOUND", "message": "Order … not found." } }
 */
ordersRouter.get('/:orderId', async (req, res) => {
  res.json(await orderService.getOrder(req.params.orderId));
});

/**
 * `PATCH /orders/:orderId` - changes the priority of an order and sends `order.priority_changed` to the partners (US-CT-16).
 *
 * @example
 * // Request
 * PATCH /orders/a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21
 * { "is_priority": true }
 * // Response 200
 * { "order_id": "a3b1e6d0-…", "order_number": "G4U-2026-000123", "is_priority": true }
 * // Response 400
 * { "error": { "code": "VALIDATION_FAILED", "message": "is_priority: Invalid input: expected boolean, received string" } }
 * // Response 404
 * { "error": { "code": "NOT_FOUND", "message": "Order … not found." } }
 * // Response 409
 * { "error": { "code": "CONFLICT", "message": "Order G4U-2026-000123 is already delivered." } }
 */
ordersRouter.patch('/:orderId', async (req, res) => {
  const { is_priority } = parsePriorityRequest(req.body);
  res.json(await orderService.setPriority(req.params.orderId, is_priority));
});

/**
 * `PUT /orders/:orderId/notes` - saves the employee's note on an order, also a delivered one (US-CT-21 AC8).
 * An empty note clears it.
 *
 * @example
 * // Request
 * PUT /orders/a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21/notes
 * { "notes": "Customer called about the colour" }
 * // Response 200
 * { "order_id": "a3b1e6d0-…", "order_number": "G4U-2026-000123", "notes": "Customer called about the colour" }
 * // Response 400
 * { "error": { "code": "VALIDATION_FAILED", "message": "notes: Too big: expected string to have <=2000 characters" } }
 * // Response 404
 * { "error": { "code": "NOT_FOUND", "message": "Order … not found." } }
 */
ordersRouter.put('/:orderId/notes', async (req, res) => {
  const { notes } = parseNotesRequest(req.body);
  res.json(await orderService.saveNotes(req.params.orderId, notes));
});

/**
 * `POST /orders/:orderId/flag` - flags an order with the issue the employee described, also a delivered one, and emails it (US-CT-25).
 *
 * @example
 * // Request
 * POST /orders/a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21/flag
 * { "issue": "Wrong logo on the mugs", "responsible_partner": "PRINTZ" }
 * // Response 200
 * { "order_id": "a3b1e6d0-…", "order_number": "G4U-2026-000123", "is_flagged": true }
 * // Response 400
 * { "error": { "code": "VALIDATION_FAILED", "message": "issue: Too small: expected string to have >=1 characters" } }
 * // Response 404
 * { "error": { "code": "NOT_FOUND", "message": "Order … not found." } }
 * // Response 409
 * { "error": { "code": "CONFLICT", "message": "Order G4U-2026-000123 is already flagged." } }
 */
ordersRouter.post('/:orderId/flag', async (req, res) => {
  res.json(await orderService.flagOrder(req.params.orderId, parseFlagRequest(req.body)));
});

/**
 * `DELETE /orders/:orderId/flag` - removes the flag of an order, without an email (US-CT-25 AC5).
 *
 * @example
 * // Request
 * DELETE /orders/a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21/flag
 * // Response 200
 * { "order_id": "a3b1e6d0-…", "order_number": "G4U-2026-000123", "is_flagged": false }
 * // Response 404
 * { "error": { "code": "NOT_FOUND", "message": "Order … not found." } }
 */
ordersRouter.delete('/:orderId/flag', async (req, res) => {
  res.json(await orderService.unflagOrder(req.params.orderId));
});

/**
 * `POST /orders/:orderId/messages` - emails a message about an order to a partner, also about a delivered order (US-CT-32).
 *
 * @example
 * // Request
 * POST /orders/a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21/messages
 * { "recipient": "DHL", "body": "Can you deliver before Friday?" }
 * // Response 202, without a body
 * // Response 400
 * { "error": { "code": "VALIDATION_FAILED", "message": "body: Too small: expected string to have >=1 characters" } }
 * // Response 404
 * { "error": { "code": "NOT_FOUND", "message": "Order … not found." } }
 * // Response 500, when the email can't be sent
 * { "error": { "code": "INTERNAL_ERROR", "message": "Something went wrong." } }
 */
ordersRouter.post('/:orderId/messages', async (req, res) => {
  await orderService.sendMessage(req.params.orderId, parseMessageRequest(req.body));
  res.status(202).end();
});

/**
 * `GET /orders/:orderId/events` - one page of the timeline of an order, oldest first.
 *
 * @example
 * // Request
 * GET /orders/a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21/events
 * // Response 200
 * { "data": [{ "event_id": "5f0c3a52-…", "event_type": "order.received", "occurred_at": "2026-11-26T14:03:00.000Z", "producer": "WEBSHOP" }], "page": 1, "page_size": 25, "total": 1 }
 * // Response 404
 * { "error": { "code": "NOT_FOUND", "message": "Order … not found." } }
 */
ordersRouter.get('/:orderId/events', async (req, res) => {
  res.json(await eventService.listOrderEvents(req.params.orderId, parsePagination(req.query)));
});

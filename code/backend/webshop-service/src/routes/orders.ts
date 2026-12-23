/**
 * Order routes for the webshop-service (products/api-specification.md, Webshop).
 *
 * Routes only translate HTTP to service calls; the logic lives in {@link OrderService}.
 *
 * @module routes/orders
 */
import { Router } from 'express';
import { orderService } from '../services/index.js';

/** Router mounted at `/orders`. */
export const ordersRouter = Router();

/**
 * `POST /orders` - places an order of a guest and saves it with its items and their personalisation.
 * Responds `201` with the Order resource, or `400 VALIDATION_FAILED` for an invalid body or an unknown SKU.
 *
 * @example
 * // Request
 * POST /orders
 * { "items": [{ "sku": "MUG-WHT-330ML-001", "quantity": 2, "personalisation": { "type": "TEXT", "text": "Happy birthday" } }],
 *   "delivery_address": { "street": "Edisonweg 4", "postal_code": "4382 NW", "city": "Vlissingen", "country": "NL" },
 *   "payment_method": "IDEAL", "guest": { "email": "sam@example.com", "full_name": "Sam de Vries" } }
 * // Response 201
 * { "order_id": "…", "order_number": "G4U-2026-000001", "status": "ORDER_RECEIVED", "total": 29.9, … }
 */
ordersRouter.post('/', async (req, res, next) => {
  try {
    res.status(201).json(await orderService.placeOrder(req.body));
  } catch (err) {
    next(err);
  }
});

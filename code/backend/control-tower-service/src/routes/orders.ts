/**
 * Routes for /orders (products/api-specification.md, Control Tower).
 *
 * @module routes/orders
 */
import { Router } from 'express';
import { prisma } from '../lib/prisma.js';

export const ordersRouter = Router();

/** The orders with everything the overview shows. */
const findOrders = () => prisma.trackedOrder.findMany();

/** Maps a database row to the TrackedOrder resource of the API spec, in snake_case. */
const toTrackedOrder = (order: Awaited<ReturnType<typeof findOrders>>[number]) => ({
  order_id: order.orderId,
  order_number: order.orderNumber,
});

/** `GET /orders` - the orders for the overview. */
ordersRouter.get('/', async (_req, res) => {
  res.json({ data: (await findOrders()).map(toTrackedOrder) });
});

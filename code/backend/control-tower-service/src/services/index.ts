/**
 * Service instances used by the routes.
 *
 * @module services
 */
import { OrderService } from './OrderService.js';

/** Shared order service. */
export const orderService = new OrderService();

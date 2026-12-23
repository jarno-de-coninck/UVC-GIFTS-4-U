/**
 * Service instances used by the routes, wired to their real dependencies.
 *
 * @module services
 */
import { OrderService } from './OrderService.js';
import { ProductService } from './ProductService.js';
import { prisma } from '../lib/prisma.js';

/** Shared order service, saving orders in the webshop database. */
export const orderService = new OrderService(prisma);

/** Shared product service, reading the webshop database. */
export const productService = new ProductService(prisma);

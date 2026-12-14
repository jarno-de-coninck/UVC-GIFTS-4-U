/**
 * Service instances used by the routes, wired to their real dependencies.
 *
 * @module services
 */
import { OrderService } from './OrderService.js';
import { ProductService } from './ProductService.js';
import { rabbitMQPublisher } from '../lib/rabbitmq.js';
import { prisma } from '../lib/prisma.js';

/** Shared order service, publishing through the service-wide RabbitMQ publisher. */
export const orderService = new OrderService(rabbitMQPublisher);

/** Shared product service, reading the webshop database. */
export const productService = new ProductService(prisma);

/**
 * Service instances used by the routes, wired to their real dependencies.
 *
 * @module services
 */
import { OrderService } from './OrderService.js';
import { ProductService } from './ProductService.js';
import { UploadService } from './UploadService.js';
import { prisma } from '../lib/prisma.js';

/** Shared order service, saving orders in the webshop database. */
export const orderService = new OrderService(prisma);

/** Where the uploaded photos and logos are saved. */
export const UPLOADS_DIR = process.env.UPLOADS_DIR || './data/uploads';

/** Shared upload service, saving images in {@link UPLOADS_DIR}. */
export const uploadService = new UploadService(UPLOADS_DIR);

/** Shared product service, reading the webshop database. */
export const productService = new ProductService(prisma);

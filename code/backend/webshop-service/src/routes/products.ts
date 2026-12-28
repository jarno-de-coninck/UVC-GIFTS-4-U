/**
 * Product routes for the webshop-service (products/api-specification.md, Webshop).
 *
 * Routes only translate HTTP to service calls; the logic lives in {@link ProductService}.
 *
 * @module routes/products
 */
import { Router } from 'express';
import { productService } from '../services/index.js';
import { parsePagination } from '../lib/pagination.js';

/** Router mounted at `/products`. */
export const productsRouter = Router();

/**
 * `GET /products` - the catalogue: every SKU of the six products.
 *
 * @example
 * // Request
 * GET /products?page=1&page_size=25
 * // Response 200
 * { "data": [{ "sku": "MUG-WHT-330ML-001", "name": "Photo mug", "description": "…", "unit_price": 14.95 }],
 *   "page": 1, "page_size": 25, "total": 6 }
 */
productsRouter.get('/', async (req, res, next) => {
  try {
    res.json(await productService.listProducts(parsePagination(req.query as Record<string, unknown>)));
  } catch (err) {
    next(err);
  }
});

/**
 * `GET /products/:sku` - one product, `404 NOT_FOUND` when the SKU is not in the catalogue.
 */
productsRouter.get('/:sku', async (req, res, next) => {
  try {
    res.json(await productService.getProduct(req.params.sku));
  } catch (err) {
    next(err);
  }
});

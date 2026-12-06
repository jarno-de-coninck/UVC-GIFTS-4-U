/**
 * Product routes for the webshop-service.
 *
 * Routes only translate HTTP to service calls; the logic lives in
 * {@link ProductService}. The API gateway forwards `/api/webshop/products` here
 * as `/products`.
 *
 * @module routes/products
 */
import { Router } from 'express';
import { productService } from '../services/index.js';

/** Router mounted at `/products`. */
export const productsRouter = Router();

/**
 * `GET /products` - all products with their stock status and expected delivery time.
 *
 * @example
 * // Response 200
 * [{ "sku": "MUG-001", "name": "Mug", "description": "…", "unit_price": 12.95,
 *    "stock_level": 200, "in_stock": true, "expected_delivery_days": 6 }]
 */
productsRouter.get('/', (_req, res) => {
  res.json(productService.listProducts());
});

/**
 * `GET /products/:sku` - one product.
 *
 * Responds with `404 NOT_FOUND` in the error format of the API specification
 * when the SKU does not exist.
 */
productsRouter.get('/:sku', (req, res) => {
  const product = productService.getProduct(req.params.sku);
  if (!product) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: `Product ${req.params.sku} does not exist.` } });
    return;
  }
  res.json(product);
});

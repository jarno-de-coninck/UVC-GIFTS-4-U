/**
 * Unit tests for the Express app setup in `app.ts`.
 *
 * Importing the app does not connect to RabbitMQ (that only happens in
 * `server.ts`), so no mocking is needed here.
 *
 * @module tests/app
 */
import { describe, it, expect } from '@jest/globals';
import request from 'supertest';
import { app } from '../src/app.js';

/** Tests for the health check endpoint. */
describe('GET /health', () => {
  it('reports the service as ok', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', service: 'webshop-service' });
  });
});

/** The real catalogue, without mocks: the route, service and repository work together. */
describe('GET /products (integration)', () => {
  it('lists the six products with stock status and delivery time', async () => {
    const res = await request(app).get('/products');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(6);
    expect(res.body[0]).toEqual(
      expect.objectContaining({
        sku: expect.any(String),
        name: expect.any(String),
        unit_price: expect.any(Number),
        stock_level: expect.any(Number),
        in_stock: expect.any(Boolean),
        expected_delivery_days: expect.any(Number),
      }),
    );
  });

  it('returns one product by SKU', async () => {
    const res = await request(app).get('/products/MUG-001');

    expect(res.status).toBe(200);
    expect(res.body.sku).toBe('MUG-001');
  });

  it('returns 404 for an unknown SKU', async () => {
    const res = await request(app).get('/products/NOPE-999');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});

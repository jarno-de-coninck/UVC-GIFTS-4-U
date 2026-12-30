/**
 * Unit tests for the `/orders` routes.
 *
 * The order service is replaced by a fake, so these tests only check the HTTP layer.
 *
 * @module tests/routes/orders
 */
import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import request from 'supertest';
import { ValidationError } from '../../src/lib/errors.js';

/** The order the fake service returns. */
const placedOrder = { order_id: 'b7c1…', order_number: 'G4U-2026-000001', status: 'ORDER_RECEIVED', items: [] };
/** Fake order service, standing in for the real one in `services/index.ts`. */
const orderService = { placeOrder: jest.fn(async (_body: unknown): Promise<unknown> => placedOrder) };
/** The products router imports this too, so the fake module must export it; these tests never call it. */
const productService = {};
jest.unstable_mockModule('../../src/services/index.js', () => ({
  orderService,
  productService,
  // Imported by the uploads router; these tests never call it
  uploadService: {},
  UPLOADS_DIR: './data/uploads',
}));

// ESM mocks only apply to modules imported after the mock is registered
const { app } = await import('../../src/app.js');

beforeEach(() => {
  jest.clearAllMocks();
});

describe('POST /orders', () => {
  it('passes the request body to the order service', async () => {
    await request(app).post('/orders').send({ items: [{ sku: 'MUG-WHT-330ML-001', quantity: 1 }] });

    expect(orderService.placeOrder).toHaveBeenCalledWith({ items: [{ sku: 'MUG-WHT-330ML-001', quantity: 1 }] });
  });

  it('responds 201 Created with the saved order', async () => {
    const res = await request(app).post('/orders').send({});

    expect(res.status).toBe(201);
    expect(res.body).toEqual(placedOrder);
  });

  it('responds 400 VALIDATION_FAILED when the order is not valid', async () => {
    orderService.placeOrder.mockRejectedValueOnce(new ValidationError('Unknown SKU: MUG-001.'));

    const res = await request(app).post('/orders').send({});

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: { code: 'VALIDATION_FAILED', message: 'Unknown SKU: MUG-001.' } });
  });
});

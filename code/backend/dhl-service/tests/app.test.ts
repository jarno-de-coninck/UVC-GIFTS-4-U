/**
 * Unit tests for the Express app setup in `app.ts`.
 *
 * Importing the app does not connect to RabbitMQ (only `server.ts` does), so
 * these tests run as if the broker is unavailable.
 *
 * @module tests/app
 */
import { describe, it, expect } from '@jest/globals';
import request from 'supertest';
import { app } from '../src/app.js';

/** Tests for the health check endpoint. */
describe('GET /health', () => {
  it('returns 200 and reports the service as ok', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', service: 'dhl-service' });
  });

  it('keeps responding while RabbitMQ is not connected', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ broker: 'disconnected' });
  });
});

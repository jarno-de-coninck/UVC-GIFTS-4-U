/**
 * Unit tests for the Express app setup in `app.ts`.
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
});

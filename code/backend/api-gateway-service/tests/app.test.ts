/**
 * Tests for the Express app setup in `app.ts`: the health check, the catch-all 404
 * and the 502 when an upstream service is down.
 *
 * @module tests/app
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { createServer } from 'node:net';
import request from 'supertest';
import type { Express } from 'express';

/** Returns the URL of a local port that nothing listens on, so a proxied request fails to connect. */
const closedPortUrl = async (): Promise<string> => {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as { port: number };
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return `http://127.0.0.1:${port}`;
};

let app: Express;

beforeAll(async () => {
  // The route modules read their target URL at import time, so set it before importing the app
  process.env.HK_EXPORT_SERVICE_URL = await closedPortUrl();
  process.env.PRINTZ_SERVICE_URL = await closedPortUrl();
  ({ app } = await import('../src/app.js'));
});

/** Tests for the health check endpoint. */
describe('GET /health', () => {
  it('reports the gateway as ok', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', service: 'api-gateway-service' });
  });
});

/** Tests for paths that no route handles. */
describe('unknown path', () => {
  it('returns 404 in the API error format', async () => {
    const res = await request(app).get('/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: 'No route for GET /does-not-exist' } });
  });

  it('names the method of the request', async () => {
    const res = await request(app).post('/does-not-exist').send({});

    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe('No route for POST /does-not-exist');
  });
});

/** Tests for a proxied path whose upstream service is down. */
describe('upstream service is down', () => {
  it('returns 502 UNAVAILABLE in the API error format', async () => {
    const res = await request(app).get('/api/hk-export/restock-orders');

    expect(res.status).toBe(502);
    expect(res.body).toEqual({ error: { code: 'UNAVAILABLE', message: 'hk-export-service is unavailable' } });
  });

  it('names printz-service when /api/printz cannot reach it', async () => {
    const res = await request(app).get('/api/printz/print-jobs');

    expect(res.status).toBe(502);
    expect(res.body).toEqual({ error: { code: 'UNAVAILABLE', message: 'printz-service is unavailable' } });
  });
});

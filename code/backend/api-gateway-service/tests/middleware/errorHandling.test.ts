/**
 * Tests for the `errorHandler` middleware in `middleware/errorHandling.ts`.
 *
 * @module tests/middleware/errorHandling
 */
import { describe, it, expect, jest, afterEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { errorHandler } from '../../src/middleware/errorHandling.js';

/** Builds a small app with one route that throws the given error. */
const appThatThrows = (error: unknown) => {
  const app = express();
  app.get('/boom', () => {
    throw error;
  });
  app.use(errorHandler);
  return app;
};

afterEach(() => {
  jest.restoreAllMocks();
});

/** Tests for unexpected errors. */
describe('errorHandler', () => {
  it('returns 500 INTERNAL_ERROR in the API error format', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});

    const res = await request(appThatThrows(new Error('database password is wrong'))).get('/boom');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' } });
  });

  it('logs the real error instead of sending it to the client', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error('database password is wrong');

    const res = await request(appThatThrows(error)).get('/boom');

    expect(consoleError).toHaveBeenCalledWith(expect.any(String), error);
    expect(JSON.stringify(res.body)).not.toContain('database password is wrong');
  });

  it('also handles a thrown value that is not an Error', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});

    const res = await request(appThatThrows('just a string')).get('/boom');

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
  });
});

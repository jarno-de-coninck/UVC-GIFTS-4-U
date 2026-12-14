/**
 * Unit tests for the error handler in `middleware/errorHandling.ts`.
 *
 * A small Express app with routes that throw, so no database is needed.
 *
 * @module tests/middleware/errorHandling
 */
import { jest, describe, it, expect } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { errorHandler } from '../../src/middleware/errorHandling.js';
import { ValidationError } from '../../src/lib/errors.js';

const app = express();
app.get('/invalid', async () => {
  throw new ValidationError('page must be a positive whole number.');
});
app.get('/broken', async () => {
  throw new Error('database is locked');
});
app.use(errorHandler);

describe('errorHandler', () => {
  it('answers a ValidationError with 400 VALIDATION_FAILED and its message', async () => {
    const res = await request(app).get('/invalid');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: { code: 'VALIDATION_FAILED', message: 'page must be a positive whole number.' } });
  });

  it('answers any other error with 500 INTERNAL_ERROR, without showing its details', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

    const res = await request(app).get('/broken');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' } });
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });
});

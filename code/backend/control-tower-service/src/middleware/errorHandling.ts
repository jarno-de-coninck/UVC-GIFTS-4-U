/**
 * Turns errors from the routes into the error format of the API spec: `{ error: { code, message } }`.
 *
 * Express 5 passes errors thrown in async routes here by itself, so routes need no try/catch.
 *
 * @module middleware/errorHandling
 */
import type { ErrorRequestHandler } from 'express';
import { ConflictError, NotFoundError, ValidationError } from '../lib/errors.js';

/** Last middleware of the app: answers every error that a route threw. */
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ValidationError) {
    res.status(400).json({ error: { code: 'VALIDATION_FAILED', message: err.message } });
    return;
  }
  if (err instanceof NotFoundError) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: err.message } });
    return;
  }
  if (err instanceof ConflictError) {
    res.status(409).json({ error: { code: 'CONFLICT', message: err.message } });
    return;
  }
  // Unexpected: log the details, but don't show them to the caller
  console.error(err);
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' } });
};

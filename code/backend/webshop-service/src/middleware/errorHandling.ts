import type { ErrorRequestHandler } from 'express';
import { FileTooLargeError, NotFoundError, ValidationError } from '../lib/errors.js';

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ValidationError) {
    res.status(400).json({ error: { code: 'VALIDATION_FAILED', message: err.message } });
    return;
  }
  if (err instanceof FileTooLargeError) {
    res.status(413).json({ error: { code: 'FILE_TOO_LARGE', message: err.message } });
    return;
  }
  if (err instanceof NotFoundError) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: err.message } });
    return;
  }
  console.error(err);
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' } });
};

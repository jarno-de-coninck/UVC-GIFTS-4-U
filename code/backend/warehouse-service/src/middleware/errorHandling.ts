import type { ErrorRequestHandler } from 'express';
import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from '../lib/errors.js';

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
  if (err instanceof BusinessRuleError) {
    res.status(422).json({ error: { code: 'BUSINESS_RULE_VIOLATED', message: err.message } });
    return;
  }
  console.error(err);
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' } });
};

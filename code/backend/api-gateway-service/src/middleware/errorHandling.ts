import { Request, Response, NextFunction, RequestHandler } from 'express';

export const asyncHandler = (fn: RequestHandler): RequestHandler =>
  (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/**
 * Last Express middleware: turns an unexpected error into a `500` in the error format of
 * products/api-specification.md. The real error is only logged, so internals never reach the client.
 */
export const errorHandler = (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unexpected error in api-gateway-service:', err);
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' } });
};

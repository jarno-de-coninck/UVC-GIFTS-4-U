/**
 * Errors the routes can throw. The error handler turns them into the error format of the API spec.
 *
 * @module lib/errors
 */

/** Invalid input from the request: answered with 400 `VALIDATION_FAILED`. */
export class ValidationError extends Error {
  /** @param message - What is wrong, written for the person calling the API. */
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

/** The requested resource doesn't exist: answered with 404 `NOT_FOUND`. */
export class NotFoundError extends Error {
  /** @param message - What was not found, written for the person calling the API. */
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

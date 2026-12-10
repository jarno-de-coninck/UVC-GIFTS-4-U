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

/** The request can't be done in the current state of the resource: answered with 409 `CONFLICT`. */
export class ConflictError extends Error {
  /** @param message - Why it is not possible now, written for the person calling the API. */
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

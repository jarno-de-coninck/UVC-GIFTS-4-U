/**
 * Reads the requests for /exceptions (products/api-specification.md, Control Tower).
 *
 * @module lib/exceptionRequest
 */
import { z } from 'zod';
import { ValidationError } from './errors.js';
import { FollowUpStatus } from '../generated/prisma/enums.js';
import type { ExceptionFilters } from '../types/index.js';

/** A follow-up status, for example `IN_PROGRESS`. */
const followUpStatusSchema = z.enum(FollowUpStatus);

/**
 * Reads the filter of `GET /exceptions`. Without `follow_up_status` it filters nothing.
 *
 * @param query - The request's query string, e.g. `{ follow_up_status: 'OPEN' }`.
 * @throws {ValidationError} When `follow_up_status` is not a FollowUpStatus.
 */
export function parseExceptionFilters(query: Record<string, unknown>): ExceptionFilters {
  if (query.follow_up_status === undefined) return {};
  const result = followUpStatusSchema.safeParse(query.follow_up_status);
  if (!result.success) throw new ValidationError(`follow_up_status must be one of ${followUpStatusSchema.options.join(', ')}.`);
  return { followUpStatus: result.data };
}

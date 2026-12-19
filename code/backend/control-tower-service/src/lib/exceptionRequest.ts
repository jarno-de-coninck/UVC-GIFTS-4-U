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

/** The longest assignee: a full name, with a company behind it. */
export const MAX_ASSIGNEE_LENGTH = 100;

/** What changes on the issue; a field that is left out stays the same. Strict, so a misspelled field is not silently ignored. */
const exceptionRequestSchema = z.strictObject({
  /** A person or partner. Empty, only spaces or null removes the assignee: saved as null */
  assigned_to: z
    .string()
    .trim()
    .max(MAX_ASSIGNEE_LENGTH)
    .transform((assignee) => assignee || null)
    .nullable()
    .optional(),
  follow_up_status: followUpStatusSchema.optional(),
});
export type ExceptionRequest = z.infer<typeof exceptionRequestSchema>;

/**
 * Reads and checks the body of `PATCH /exceptions/{exception_id}`.
 *
 * @param body - The parsed JSON body of the request.
 * @throws {ValidationError} When a field is unknown, `assigned_to` is longer than {@link MAX_ASSIGNEE_LENGTH} characters
 * or `follow_up_status` is not a FollowUpStatus.
 */
export function parseExceptionRequest(body: unknown): ExceptionRequest {
  const result = exceptionRequestSchema.safeParse(body);
  if (result.success) return result.data;
  const [issue] = result.error.issues;
  throw new ValidationError(`${issue.path.join('.') || 'body'}: ${issue.message}`);
}

/**
 * Reads the filter of `GET /exceptions`: one or more statuses with a comma between them. Without `follow_up_status` it filters nothing.
 *
 * @param query - The request's query string, e.g. `{ follow_up_status: 'OPEN,IN_PROGRESS' }`.
 * @throws {ValidationError} When one of the statuses is not a FollowUpStatus.
 */
export function parseExceptionFilters(query: Record<string, unknown>): ExceptionFilters {
  if (query.follow_up_status === undefined) return {};
  const result = z.array(followUpStatusSchema).safeParse(String(query.follow_up_status).split(','));
  if (!result.success) throw new ValidationError(`follow_up_status must be one or more of ${followUpStatusSchema.options.join(', ')}.`);
  return { followUpStatuses: result.data };
}

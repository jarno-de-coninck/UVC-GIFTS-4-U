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
 * Reads the filters of `GET /exceptions`. A filter that is not given filters nothing.
 * `follow_up_status` is one or more statuses with a comma between them.
 *
 * @param query - The request's query string, e.g. `{ follow_up_status: 'OPEN,IN_PROGRESS', open_orders: 'true' }`.
 * @throws {ValidationError} When one of the statuses is not a FollowUpStatus, or `open_orders` is not `true` or `false`.
 */
export function parseExceptionFilters({ follow_up_status, open_orders }: Record<string, unknown>): ExceptionFilters {
  if (open_orders !== undefined && open_orders !== 'true' && open_orders !== 'false') throw new ValidationError('open_orders must be true or false.');
  const openOrdersOnly = open_orders === 'true';
  if (follow_up_status === undefined) return { openOrdersOnly };
  const result = z.array(followUpStatusSchema).safeParse(String(follow_up_status).split(','));
  if (!result.success) throw new ValidationError(`follow_up_status must be one or more of ${followUpStatusSchema.options.join(', ')}.`);
  return { followUpStatuses: result.data, openOrdersOnly };
}

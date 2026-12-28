/**
 * Reads the body of `POST /orders/{order_id}/flag` (products/api-specification.md, Request bodies).
 *
 * @module lib/flagRequest
 */
import { z } from 'zod';
import { envelopeSchema } from '../events.js';
import { ValidationError } from './errors.js';

/** The longest issue, the same as a note on the order. */
export const MAX_ISSUE_LENGTH = 2000;

/** What is wrong with the order, and the partner that has to solve it. */
const flagRequestSchema = z.object({
  issue: z.string().trim().min(1).max(MAX_ISSUE_LENGTH),
  /** Any value of the Partner enum, which is also the sender of every message */
  responsible_partner: envelopeSchema.shape.producer,
});
export type FlagRequest = z.infer<typeof flagRequestSchema>;

/**
 * Reads and checks the body of `POST /orders/{order_id}/flag`.
 *
 * @param body - The parsed JSON body of the request.
 * @throws {ValidationError} When `issue` is empty or longer than {@link MAX_ISSUE_LENGTH} characters, or `responsible_partner` is not a Partner.
 */
export function parseFlagRequest(body: unknown): FlagRequest {
  const result = flagRequestSchema.safeParse(body);
  if (result.success) return result.data;
  const [issue] = result.error.issues;
  throw new ValidationError(`${issue.path.join('.') || 'body'}: ${issue.message}`);
}

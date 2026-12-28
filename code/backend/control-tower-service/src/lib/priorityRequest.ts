/**
 * Reads the body of `PATCH /orders/{order_id}` (products/api-specification.md, Request bodies).
 *
 * @module lib/priorityRequest
 */
import { z } from 'zod';
import { ValidationError } from './errors.js';

/** The new priority of the order: true makes it a priority order. */
const priorityRequestSchema = z.object({ is_priority: z.boolean() });
export type PriorityRequest = z.infer<typeof priorityRequestSchema>;

/**
 * Reads and checks the body of `PATCH /orders/{order_id}`.
 *
 * @param body - The parsed JSON body of the request.
 * @throws {ValidationError} When `is_priority` is missing or not a boolean, e.g. `is_priority: Invalid input: expected boolean, received string`.
 */
export function parsePriorityRequest(body: unknown): PriorityRequest {
  const result = priorityRequestSchema.safeParse(body);
  if (result.success) return result.data;
  const [issue] = result.error.issues;
  throw new ValidationError(`${issue.path.join('.') || 'body'}: ${issue.message}`);
}

/**
 * Reads the body of `POST /actions` (products/api-specification.md, Request bodies).
 * Every action type needs other fields, so every type has its own schema.
 *
 * @module lib/actionRequest
 */
import { z } from 'zod';
import { ValidationError } from './errors.js';

/** A reprint of one order item. */
const reprintSchema = z.object({
  action_type: z.literal('REPRINT'),
  order_id: z.uuid(),
  order_item_id: z.uuid(),
  quantity: z.int().min(1),
  reason: z.string().trim().min(1),
});

/** The body of `POST /actions`: `action_type` decides which schema applies. More types are added per acceptance criterion. */
const actionRequestSchema = z.discriminatedUnion('action_type', [reprintSchema]);
export type ActionRequest = z.infer<typeof actionRequestSchema>;

/**
 * Reads and checks the body of `POST /actions`.
 *
 * @param body - The parsed JSON body of the request.
 * @throws {ValidationError} When a field that the action type needs is missing or invalid, e.g. `order_item_id: Invalid UUID`.
 */
export function parseActionRequest(body: unknown): ActionRequest {
  const result = actionRequestSchema.safeParse(body);
  if (result.success) return result.data;
  // The first problem is enough for the caller to fix the request
  const [issue] = result.error.issues;
  throw new ValidationError(`${issue.path.join('.') || 'body'}: ${issue.message}`);
}

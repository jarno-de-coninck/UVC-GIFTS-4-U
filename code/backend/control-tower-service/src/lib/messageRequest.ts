/**
 * Reads the body of `POST /orders/{order_id}/messages` (products/api-specification.md, Request bodies).
 *
 * @module lib/messageRequest
 */
import { z } from 'zod';
import { ValidationError } from './errors.js';

/** The longest message, the same as a note on the order. */
export const MAX_MESSAGE_LENGTH = 2000;

/** The partner that gets the message, and its text. */
const messageRequestSchema = z.object({
  /** The companies in the supply chain: the Partner enum without our own webshop and Control Tower */
  recipient: z.enum(['WAREHOUSE', 'PRINTZ', 'DHL', 'HK_EXPORT']),
  body: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
});
export type MessageRequest = z.infer<typeof messageRequestSchema>;

/**
 * Reads and checks the body of `POST /orders/{order_id}/messages`.
 *
 * @param body - The parsed JSON body of the request.
 * @throws {ValidationError} When `recipient` is not one of the partners above, or `body` is empty (US-CT-32 AC4) or longer than {@link MAX_MESSAGE_LENGTH} characters.
 */
export function parseMessageRequest(body: unknown): MessageRequest {
  const result = messageRequestSchema.safeParse(body);
  if (result.success) return result.data;
  const [issue] = result.error.issues;
  throw new ValidationError(`${issue.path.join('.') || 'body'}: ${issue.message}`);
}

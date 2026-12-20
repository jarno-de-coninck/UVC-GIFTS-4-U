/**
 * Reads the requests for /notifications (products/api-specification.md, Control Tower).
 *
 * @module lib/notificationRequest
 */
import { z } from 'zod';
import { ValidationError } from './errors.js';
import type { NotificationFilters } from '../types/index.js';

/** Whether the employee has read the notification. */
const notificationRequestSchema = z.object({ is_read: z.boolean() });
export type NotificationRequest = z.infer<typeof notificationRequestSchema>;

/**
 * Reads the filter of `GET /notifications`. Without `is_read` it filters nothing.
 *
 * @param query - The request's query string, e.g. `{ is_read: 'false' }`.
 * @throws {ValidationError} When `is_read` is not `true` or `false`.
 */
export function parseNotificationFilters(query: Record<string, unknown>): NotificationFilters {
  if (query.is_read === undefined) return {};
  if (query.is_read !== 'true' && query.is_read !== 'false') throw new ValidationError('is_read must be true or false.');
  return { isRead: query.is_read === 'true' };
}

/**
 * Reads and checks the body of `PATCH /notifications/{notification_id}`.
 *
 * @param body - The parsed JSON body of the request.
 * @throws {ValidationError} When `is_read` is missing or not a boolean, e.g. `is_read: Invalid input: expected boolean, received string`.
 */
export function parseNotificationRequest(body: unknown): NotificationRequest {
  const result = notificationRequestSchema.safeParse(body);
  if (result.success) return result.data;
  const [issue] = result.error.issues;
  throw new ValidationError(`${issue.path.join('.') || 'body'}: ${issue.message}`);
}

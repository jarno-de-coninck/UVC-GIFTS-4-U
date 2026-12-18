/**
 * Reads the body of `PUT /orders/{order_id}/notes` (products/api-specification.md, Request bodies).
 *
 * @module lib/notesRequest
 */
import { z } from 'zod';
import { ValidationError } from './errors.js';

/** The longest note: enough for a few paragraphs, and it keeps one request from filling the database. */
export const MAX_NOTES_LENGTH = 2000;

/** The new note of the order. An empty note, or only spaces, clears it: saved as null. */
const notesRequestSchema = z.object({
  notes: z
    .string()
    .max(MAX_NOTES_LENGTH)
    .transform((notes) => (notes.trim() ? notes : null)),
});
export type NotesRequest = z.infer<typeof notesRequestSchema>;

/**
 * Reads and checks the body of `PUT /orders/{order_id}/notes`.
 *
 * @param body - The parsed JSON body of the request.
 * @throws {ValidationError} When `notes` is missing, not a string or longer than {@link MAX_NOTES_LENGTH} characters.
 */
export function parseNotesRequest(body: unknown): NotesRequest {
  const result = notesRequestSchema.safeParse(body);
  if (result.success) return result.data;
  const [issue] = result.error.issues;
  throw new ValidationError(`${issue.path.join('.') || 'body'}: ${issue.message}`);
}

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

/** An extra restock of one SKU, on top of the automatic restocks at the reorder point. */
const extraRestockSchema = z.object({
  action_type: z.literal('EXTRA_RESTOCK'),
  sku: z.string().trim().min(1),
  quantity: z.int().min(1),
  reason: z.string().trim().min(1),
});

/** An address as in products/api-message-design.md (Address). */
const addressSchema = z.object({
  street: z.string().trim().min(1),
  postal_code: z.string().trim().min(1),
  city: z.string().trim().min(1),
  country: z.string().length(2),
});

/**
 * A new delivery attempt of the parcel to the customer.
 * No tracking number: the Control Tower takes it from the DHL events of the order, which the page doesn't know.
 */
const redeliverySchema = z.object({
  action_type: z.literal('REDELIVERY'),
  order_id: z.uuid(),
  /** Only after a `WRONG_ADDRESS` exception: where DHL delivers the parcel instead */
  new_address: addressSchema.optional(),
  reason: z.string().trim().min(1),
});

/** The body of `POST /actions`: `action_type` decides which schema applies. */
const actionRequestSchema = z.discriminatedUnion('action_type', [reprintSchema, extraRestockSchema, redeliverySchema]);
export type ActionRequest = z.infer<typeof actionRequestSchema>;
export type ReprintRequest = z.infer<typeof reprintSchema>;
export type ExtraRestockRequest = z.infer<typeof extraRestockSchema>;
export type RedeliveryRequest = z.infer<typeof redeliverySchema>;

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

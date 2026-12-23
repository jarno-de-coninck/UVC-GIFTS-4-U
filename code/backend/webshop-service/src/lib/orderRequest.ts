/**
 * The body of `POST /orders` (products/api-specification.md, Webshop), with the shared `OrderLine`,
 * `Personalisation` and `Address` objects of products/api-message-design.md.
 *
 * @module lib/orderRequest
 */
import { z } from 'zod';
import { ValidationError } from './errors.js';

const filled = z.string().trim().min(1);

/** The personalisation of one item: a text, or the `asset_url` of an uploaded photo or logo. */
const Personalisation = z.discriminatedUnion('type', [
  z.object({ type: z.literal('TEXT'), text: filled }),
  z.object({ type: z.literal('PHOTO'), asset_url: filled }),
  z.object({ type: z.literal('LOGO'), asset_url: filled }),
]);

/** An `OrderLine` without `order_item_id`, which the webshop creates. No personalisation means a blank product. */
const OrderLineInput = z.object({
  sku: filled,
  quantity: z.int().min(1),
  personalisation: Personalisation.nullish(),
});

const Address = z.object({
  street: filled,
  postal_code: filled,
  city: filled,
  country: z.string().regex(/^[A-Z]{2}$/, 'must be a 2-letter country code, for example NL'),
});

/**
 * The body of `POST /orders`. Only a guest can order until there are accounts (US-WS-15), so `guest` is required.
 * `simulate_payment` follows with US-WS-10 and is ignored until then.
 */
export const PlaceOrderRequest = z.object({
  items: z.array(OrderLineInput).min(1),
  delivery_address: Address,
  payment_method: z.enum(['IDEAL', 'CREDIT_CARD', 'INVOICE']),
  guest: z.object({ email: z.email().transform((email) => email.toLowerCase()), full_name: filled }),
});

export type PlaceOrderRequest = z.infer<typeof PlaceOrderRequest>;
export type PersonalisationInput = z.infer<typeof Personalisation>;

/**
 * Checks the body of `POST /orders`.
 *
 * @throws {ValidationError} With every field that is wrong, for example `items.0.personalisation.text: ...`.
 */
export function parsePlaceOrderRequest(body: unknown): PlaceOrderRequest {
  const result = PlaceOrderRequest.safeParse(body);
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`);
  throw new ValidationError(`The order is not valid. ${problems.join('; ')}.`);
}

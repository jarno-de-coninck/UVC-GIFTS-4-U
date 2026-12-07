/**
 * Zod schemas for the messages in products/api-message-design.md.
 * The TypeScript types are inferred from them, so schema and type can't drift apart.
 *
 * @module events
 */
import { z } from 'zod';

/** Any value that can be sent as JSON. */
export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

/** Checks a JSON value, so `data` can be saved as Prisma Json without a cast. */
const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(jsonValueSchema), z.record(jsonValueSchema)]),
);

/** The envelope around every message. `data` is checked per event type in handlers.ts. */
export const envelopeSchema = z.object({
  event_id: z.string().uuid(),
  event_type: z.string().min(1),
  event_version: z.number().int().min(1),
  /** ISO 8601 timestamp */
  occurred_at: z.string().datetime(),
  /** The Partner enum: the service that sent the message */
  producer: z.enum(['WEBSHOP', 'WAREHOUSE', 'PRINTZ', 'DHL', 'HK_EXPORT', 'CONTROL_TOWER']),
  /** The order (or restock order) the message is about */
  correlation_id: z.string().uuid(),
  /** The event_id of the message that caused this one */
  causation_id: z.string().uuid().optional(),
  data: z.record(jsonValueSchema),
});
export type EventEnvelope = z.infer<typeof envelopeSchema>;

/** The parts of the `order.received` data the Control Tower uses. Other fields are allowed and ignored. */
export const orderReceivedSchema = z.object({
  order_id: z.string().uuid(),
  order_number: z.string().min(1),
  customer_type: z.enum(['B2B', 'B2C']),
  items: z.array(z.object({ order_item_id: z.string().uuid(), sku: z.string().min(1) })).min(1),
  /** ISO 8601 timestamp, for example `2026-12-02T17:00:00Z` */
  promised_delivery_date: z.string().datetime(),
});
export type OrderReceived = z.infer<typeof orderReceivedSchema>;

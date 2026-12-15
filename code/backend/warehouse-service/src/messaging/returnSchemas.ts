import { z } from 'zod';
import { RoutingKey } from './topology.js';

const uuid = z.uuid();
const timestamp = z.iso.datetime({ offset: true });
const nonEmpty = z.string().min(1);
const positiveInt = z.int().min(1);

export const ReturnResolvedEvent = z.object({
  event_id: uuid,
  event_type: z.literal(RoutingKey.RETURN_RESOLVED),
  event_version: z.literal(1),
  occurred_at: timestamp,
  producer: z.literal('WEBSHOP'),
  correlation_id: uuid,
  causation_id: uuid.optional(),
  data: z.object({
    return_id: uuid,
    order_id: uuid,
    order_item_id: uuid,
    resolution: z.enum(['REPRINT', 'REPLACEMENT', 'REFUND', 'REJECTED']),
    requires_physical_return: z.boolean(),
    sku: nonEmpty.optional(),
    quantity: positiveInt.optional(),
    reason: z.enum(['WRONG_PRODUCT', 'WRONG_PRINT', 'DAMAGED', 'OTHER']).optional(),
  }),
});

export type ReturnResolvedEvent = z.infer<typeof ReturnResolvedEvent>;

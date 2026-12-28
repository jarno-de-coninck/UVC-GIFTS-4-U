/**
 * Unit tests for the Zod schemas in `src/events.ts`.
 *
 * @module tests/events
 */
import { randomUUID } from 'node:crypto';
import { describe, it, expect } from '@jest/globals';
import { envelopeSchema, orderReceivedSchema } from '../src/events.js';
import { envelope, orderReceived } from './helpers/events.js';

/** Tests for the envelope around every message. */
describe('envelopeSchema', () => {
  it('accepts an envelope from the shared event contract', () => {
    expect(envelopeSchema.safeParse(envelope('order.received', orderReceived)).success).toBe(true);
  });

  it('keeps the optional causation_id', () => {
    const causationId = randomUUID();

    const event = envelopeSchema.parse({ ...envelope('order.received', orderReceived), causation_id: causationId });

    expect(event.causation_id).toBe(causationId);
  });

  it('rejects an envelope without event_id', () => {
    expect(envelopeSchema.safeParse({ ...envelope('order.received', orderReceived), event_id: undefined }).success).toBe(false);
  });

  it('rejects an unknown producer', () => {
    expect(envelopeSchema.safeParse({ ...envelope('order.received', orderReceived), producer: 'AMAZON' }).success).toBe(false);
  });
});

/** Tests for the data of an order.received event. */
describe('orderReceivedSchema', () => {
  it('accepts the data of an order.received event', () => {
    expect(orderReceivedSchema.safeParse(orderReceived).success).toBe(true);
  });

  it('rejects an order without items', () => {
    expect(orderReceivedSchema.safeParse({ ...orderReceived, items: [] }).success).toBe(false);
  });

  it('rejects an unknown customer type', () => {
    expect(orderReceivedSchema.safeParse({ ...orderReceived, customer_type: 'B2X' }).success).toBe(false);
  });

  it('rejects an order without is_priority, as the contract requires it', () => {
    expect(orderReceivedSchema.safeParse({ ...orderReceived, is_priority: undefined }).success).toBe(false);
  });

  it('US-CT-29: rejects an order without placed_at, as the contract requires it', () => {
    expect(orderReceivedSchema.safeParse({ ...orderReceived, placed_at: undefined }).success).toBe(false);
  });
});

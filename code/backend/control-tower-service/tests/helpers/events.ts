/**
 * Test messages that follow products/api-message-design.md.
 *
 * @module tests/helpers/events
 */
import { randomUUID } from 'node:crypto';
import type { EventEnvelope, ExceptionEvent, OrderReceived } from '../../src/events.js';

/** The order every test event is about. */
export const ORDER_ID = 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21';

/** The occurred_at of every test event, unless a test sets its own. */
export const OCCURRED_AT = '2026-11-26T14:03:00Z';

/** The data of an order.received event with two products. */
export const orderReceived: OrderReceived = {
  order_id: ORDER_ID,
  order_number: 'G4U-2026-000123',
  customer_type: 'B2B',
  is_priority: true,
  // SKU format: <product>-<colour>-<size>-<number>
  items: [
    { order_item_id: 'e1f2a3b4-c5d6-4e7f-8a9b-0c1d2e3f4a5b', sku: 'TSH-WHT-M-001', quantity: 2 },
    { order_item_id: '9b8c7d6e-5f4a-4b3c-8d2e-1f0a9b8c7d6e', sku: 'TSH-BLK-L-001', quantity: 1 },
  ],
  promised_delivery_date: '2026-12-02T17:00:00Z',
  // A few minutes before OCCURRED_AT: the webshop sends the event after the payment
  placed_at: '2026-11-26T14:00:00Z',
};

type ExceptionInfo = ExceptionEvent['exception'];

/** The exception part of a problem event (ExceptionInfo in products/api-message-design.md). */
export const exceptionInfo = (
  exceptionType: ExceptionInfo['exception_type'],
  problemDimension: ExceptionInfo['problem_dimension'],
  revisedDate?: string,
): ExceptionEvent => ({
  exception: {
    exception_type: exceptionType,
    problem_dimension: problemDimension,
    reason: `Test: ${exceptionType}`,
    ...(revisedDate && { revised_date: revisedDate }),
  },
});

/** Wraps `data` in an envelope with a new event_id, like a real message. */
export function envelope(
  eventType: string,
  data: EventEnvelope['data'],
  producer: EventEnvelope['producer'] = 'WEBSHOP',
  correlationId = ORDER_ID,
): EventEnvelope {
  return {
    event_id: randomUUID(),
    event_type: eventType,
    event_version: 1,
    occurred_at: OCCURRED_AT,
    producer,
    correlation_id: correlationId,
    data,
  };
}

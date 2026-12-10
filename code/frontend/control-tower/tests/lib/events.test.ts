/**
 * Unit tests for the labels and kinds of the events in the timeline.
 *
 * @module tests/lib/events
 */
import { describe, it, expect } from 'vitest';
import { eventKind } from '../../src/lib/events.js';

/** Tests for US-CT-21 AC5: exception and return events are marked in the timeline. */
describe('eventKind', () => {
  it.each(['stock.out_of_stock', 'print.delayed', 'print.failed', 'shipment.delayed', 'shipment.failed'])(
    'AC5: %s is an exception, because it carries an ExceptionInfo',
    (eventType) => {
      expect(eventKind(eventType)).toBe('exception');
    }
  );

  it.each(['return.requested', 'return.resolved', 'return.received'])('AC5: %s is a return', (eventType) => {
    expect(eventKind(eventType)).toBe('return');
  });

  it.each(['order.received', 'stock.reserved', 'print.started', 'shipment.delivered', 'order.gift_wrapped'])(
    '%s is a normal event, also with the prefix of an exception or an unknown type',
    (eventType) => {
      expect(eventKind(eventType)).toBe('event');
    }
  );
});

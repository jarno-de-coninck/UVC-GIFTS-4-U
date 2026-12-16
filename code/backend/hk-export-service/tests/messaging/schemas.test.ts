/**
 * Unit tests for the HK event schemas (US-HK-14 AC2).
 *
 * @module tests/messaging/schemas
 */
import { describe, it, expect } from '@jest/globals';
import { HkEvent, RestockOrderedEvent } from '../../src/messaging/schemas.js';
import { restockConfirmed, restockDelayed, restockDispatched, restockOrdered, transportRequested } from './fixtures.js';

const isValid = (event: unknown) => HkEvent.safeParse(event).success;

describe('HkEvent', () => {
  it.each([
    ['restock.confirmed', restockConfirmed()],
    ['restock.dispatched', restockDispatched()],
    ['restock.delayed', restockDelayed()],
    ['transport.requested', transportRequested()],
  ])('accepts a valid %s event', (_eventType, event) => {
    expect(isValid(event)).toBe(true);
  });

  it('rejects an event type HK does not publish', () => {
    expect(isValid({ ...restockConfirmed(), event_type: 'restock.ordered' })).toBe(false);
  });
});

describe('envelope', () => {
  it.each(['event_id', 'event_type', 'event_version', 'occurred_at', 'producer', 'correlation_id', 'data'])(
    'rejects an event without %s',
    (field) => {
      const event: Record<string, unknown> = restockConfirmed();
      delete event[field];

      expect(isValid(event)).toBe(false);
    },
  );

  it('accepts an optional causation_id', () => {
    expect(isValid({ ...restockConfirmed(), causation_id: '0e9b1c44-73d2-4f0a-b6a1-9f3c2d8e7a10' })).toBe(true);
  });

  it('rejects an event_id that is not a uuid', () => {
    expect(isValid({ ...restockConfirmed(), event_id: '12345' })).toBe(false);
  });

  it('rejects a producer other than HK_EXPORT', () => {
    expect(isValid({ ...restockConfirmed(), producer: 'WAREHOUSE' })).toBe(false);
  });

  it('rejects an occurred_at that is not an ISO timestamp', () => {
    expect(isValid({ ...restockConfirmed(), occurred_at: '02-12-2026 10:00' })).toBe(false);
  });

  it('rejects an unknown event_version', () => {
    expect(isValid({ ...restockConfirmed(), event_version: 2 })).toBe(false);
  });

  it('rejects a correlation_id that is not the restock order', () => {
    expect(isValid({ ...restockConfirmed(), correlation_id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d' })).toBe(false);
  });
});

describe('restock.ordered (incoming)', () => {
  const isValidOrder = (event: unknown) => RestockOrderedEvent.safeParse(event).success;
  const ACTION_ID = '0e9b1c44-73d2-4f0a-b6a1-9f3c2d8e7a10';

  it('accepts a valid AUTOMATIC restock order', () => {
    expect(isValidOrder(restockOrdered())).toBe(true);
  });

  it('accepts a MANUAL restock order with an action_id', () => {
    const event = restockOrdered();

    expect(isValidOrder({ ...event, data: { ...event.data, trigger_type: 'MANUAL', action_id: ACTION_ID } })).toBe(true);
  });

  it('rejects a MANUAL restock order without an action_id', () => {
    const event = restockOrdered();

    expect(isValidOrder({ ...event, data: { ...event.data, trigger_type: 'MANUAL' } })).toBe(false);
  });

  it.each(['restock_order_id', 'sku', 'quantity_ordered', 'trigger_type', 'requested_delivery_date'])(
    'rejects an order without %s',
    (field) => {
      const event = restockOrdered();
      const data: Record<string, unknown> = { ...event.data };
      delete data[field];

      expect(isValidOrder({ ...event, data })).toBe(false);
    },
  );

  it.each([0, -5, 2.5])('rejects a quantity_ordered of %p', (quantity) => {
    const event = restockOrdered();
    event.data.quantity_ordered = quantity;

    expect(isValidOrder(event)).toBe(false);
  });

  it('rejects an empty sku', () => {
    const event = restockOrdered();
    event.data.sku = '';

    expect(isValidOrder(event)).toBe(false);
  });

  it('rejects an unknown trigger_type', () => {
    const event = restockOrdered();
    event.data.trigger_type = 'SOMETIMES';

    expect(isValidOrder(event)).toBe(false);
  });

  it('rejects an order without event_id', () => {
    const event: Record<string, unknown> = restockOrdered();
    delete event.event_id;

    expect(isValidOrder(event)).toBe(false);
  });

  it('rejects a producer other than WAREHOUSE', () => {
    expect(isValidOrder({ ...restockOrdered(), producer: 'HK_EXPORT' })).toBe(false);
  });

  it('rejects a correlation_id that is not the restock order', () => {
    expect(isValidOrder({ ...restockOrdered(), correlation_id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d' })).toBe(false);
  });

  it('is not an event HK may publish', () => {
    expect(isValid(restockOrdered())).toBe(false);
  });
});

describe('restock.confirmed', () => {
  it('rejects a quantity_ordered of 0', () => {
    const event = restockConfirmed();
    event.data.quantity_ordered = 0;

    expect(isValid(event)).toBe(false);
  });

  it('rejects a quantity_ordered given as text', () => {
    const event = { ...restockConfirmed(), data: { ...restockConfirmed().data, quantity_ordered: '50' } };

    expect(isValid(event)).toBe(false);
  });
});

describe('restock.dispatched', () => {
  it('rejects dispatching more than was ordered', () => {
    const event = restockDispatched();
    event.data.quantity_dispatched = 51;

    expect(isValid(event)).toBe(false);
  });

  it('rejects an event without is_partial', () => {
    const event = restockDispatched();
    const data: Record<string, unknown> = { ...event.data };
    delete data.is_partial;

    expect(isValid({ ...event, data })).toBe(false);
  });

  describe('problem_dimension (US-HK-08 AC3)', () => {
    it('accepts a partial delivery with QUANTITY', () => {
      expect(isValid(restockDispatched())).toBe(true);
    });

    it('accepts a full dispatch without problem_dimension', () => {
      const event = restockDispatched();
      const data: Record<string, unknown> = { ...event.data, quantity_dispatched: 50, is_partial: false };
      delete data.problem_dimension;

      expect(isValid({ ...event, data })).toBe(true);
    });

    it('rejects a partial delivery without problem_dimension', () => {
      const event = restockDispatched();
      const data: Record<string, unknown> = { ...event.data };
      delete data.problem_dimension;

      expect(isValid({ ...event, data })).toBe(false);
    });

    it('rejects a partial delivery with another category than QUANTITY', () => {
      const event = { ...restockDispatched(), data: { ...restockDispatched().data, problem_dimension: 'TIME' } };

      expect(isValid(event)).toBe(false);
    });

    it('rejects a full dispatch with problem_dimension', () => {
      const event = { ...restockDispatched(), data: { ...restockDispatched().data, quantity_dispatched: 50, is_partial: false } };

      expect(isValid(event)).toBe(false);
    });
  });
});

describe('restock.delayed', () => {
  it('rejects a delay without a revised_date', () => {
    const event = restockDelayed();
    const exception: Record<string, unknown> = { ...event.data.exception };
    delete exception.revised_date;

    expect(isValid({ ...event, data: { ...event.data, exception } })).toBe(false);
  });

  it('rejects an exception type other than DISPATCH_DELAY', () => {
    const event = restockDelayed();
    event.data.exception.exception_type = 'CUSTOMS_DELAY';

    expect(isValid(event)).toBe(false);
  });

  it('rejects an unknown problem_dimension', () => {
    const event = restockDelayed();
    event.data.exception.problem_dimension = 'MONEY';

    expect(isValid(event)).toBe(false);
  });
});

describe('transport.requested', () => {
  it('rejects a leg other than SUPPLIER_TO_WAREHOUSE', () => {
    const event = transportRequested();
    event.data.leg = 'WAREHOUSE_TO_PRINTZ';

    expect(isValid(event)).toBe(false);
  });

  it('rejects a country that is not a 2-letter code', () => {
    const event = transportRequested();
    event.data.origin.country = 'Hong Kong';

    expect(isValid(event)).toBe(false);
  });

  it('rejects a correlation_id that is not the reference_id', () => {
    const event = transportRequested();
    event.data.reference_id = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

    expect(isValid(event)).toBe(false);
  });
});

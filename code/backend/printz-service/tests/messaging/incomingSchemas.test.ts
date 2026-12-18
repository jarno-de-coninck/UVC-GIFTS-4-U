/**
 * Unit tests for the schema of `print.requested` (US-PZ-01 AC2).
 *
 * Each test breaks one field of a valid print order, so it shows exactly
 * which field makes a print order invalid.
 *
 * @module tests/messaging/incomingSchemas
 */
import { describe, it, expect } from '@jest/globals';
import { PrintRequestedEvent, ShipmentDeliveredEvent } from '../../src/messaging/incomingSchemas.js';
import { printRequested, shipmentDelivered } from './fixtures.js';

const ACTION_ID = 'c3d4e5f6-a7b8-4c9d-8e0f-1a2b3c4d5e6f';

const isValid = (event: unknown) => PrintRequestedEvent.safeParse(event).success;

/** The valid print order with some of its data fields changed. */
const withData = (data: Record<string, unknown>) => {
  const event = printRequested();
  return { ...event, data: { ...event.data, ...data } };
};

/** The valid print order with the personalisation of its first item replaced (or removed with `undefined`). */
const withPersonalisation = (personalisation: Record<string, unknown> | undefined) => {
  const event = printRequested();
  const [first, ...rest] = event.data.items;
  return withData({ items: [{ ...first, personalisation }, ...rest] });
};

describe('print.requested', () => {
  it('accepts a valid print order', () => {
    expect(isValid(printRequested())).toBe(true);
  });

  it('accepts a reprint with the action_id of the Control Tower', () => {
    expect(isValid(withData({ is_reprint: true, action_id: ACTION_ID }))).toBe(true);
  });
});

describe('print.requested personalisation (US-PZ-01 AC2)', () => {
  it('rejects an item without a personalisation', () => {
    expect(isValid(withPersonalisation(undefined))).toBe(false);
  });

  it('rejects a TEXT personalisation without a text', () => {
    expect(isValid(withPersonalisation({ type: 'TEXT' }))).toBe(false);
  });

  it('rejects a TEXT personalisation with an empty text', () => {
    expect(isValid(withPersonalisation({ type: 'TEXT', text: '' }))).toBe(false);
  });

  it.each(['PHOTO', 'LOGO'])('rejects a %s personalisation without an asset_url', (type) => {
    expect(isValid(withPersonalisation({ type }))).toBe(false);
  });

  it('rejects a personalisation type PRINTZ does not know', () => {
    expect(isValid(withPersonalisation({ type: 'ENGRAVING', text: 'Hi' }))).toBe(false);
  });
});

describe('print.requested data', () => {
  it('rejects a print order without items', () => {
    expect(isValid(withData({ items: [] }))).toBe(false);
  });

  it('rejects a reprint without an action_id', () => {
    expect(isValid(withData({ is_reprint: true }))).toBe(false);
  });

  it('rejects an item with a quantity of 0', () => {
    const event = printRequested();
    const [first, ...rest] = event.data.items;
    expect(isValid(withData({ items: [{ ...first, quantity: 0 }, ...rest] }))).toBe(false);
  });

  it.each(['MUG-WHT-330ML-002', 'MUG-001', 'mug-wht-330ml-001'])(
    'rejects an item with a SKU that is not in the fixed list: %s',
    (sku) => {
      const event = printRequested();
      const [first, ...rest] = event.data.items;
      expect(isValid(withData({ items: [{ ...first, sku }, ...rest] }))).toBe(false);
    },
  );

  it('rejects a delivery address without a 2-letter country code', () => {
    expect(isValid(withData({ ship_to: { ...printRequested().data.ship_to, country: 'Netherlands' } }))).toBe(false);
  });
});

describe('print.requested envelope', () => {
  it.each(['event_id', 'event_type', 'event_version', 'occurred_at', 'producer', 'correlation_id', 'data'])(
    'rejects a message without %s',
    (field) => {
      const event: Record<string, unknown> = printRequested();
      delete event[field];

      expect(isValid(event)).toBe(false);
    },
  );

  it('rejects a print order that does not come from the warehouse', () => {
    expect(isValid({ ...printRequested(), producer: 'WEBSHOP' })).toBe(false);
  });

  it('rejects another event type', () => {
    expect(isValid({ ...printRequested(), event_type: 'print.started' })).toBe(false);
  });

  it('rejects a correlation_id that is not the order_id', () => {
    expect(isValid({ ...printRequested(), correlation_id: ACTION_ID })).toBe(false);
  });
});

describe('shipment.delivered', () => {
  const delivered = (data: Record<string, unknown> = {}, envelope: Record<string, unknown> = {}) => {
    const event = shipmentDelivered();
    return ShipmentDeliveredEvent.safeParse({ ...event, ...envelope, data: { ...event.data, ...data } }).success;
  };

  it('accepts the delivery of the blanks of an order', () => {
    expect(delivered()).toBe(true);
  });

  it.each(['SUPPLIER_TO_WAREHOUSE', 'PRINTZ_TO_CUSTOMER', 'CUSTOMER_TO_WAREHOUSE'])('accepts a delivery on leg %s, which PRINTZ ignores later', (leg) => {
    expect(delivered({ leg })).toBe(true);
  });

  it.each([
    ['an unknown leg', { leg: 'PRINTZ_TO_MOON' }, {}],
    ['a reference_id that is not a uuid', { reference_id: 'order-1' }, {}],
    ['no delivered_at', { delivered_at: undefined }, {}],
    ['another producer than DHL', {}, { producer: 'WAREHOUSE' }],
  ])('rejects a delivery with %s', (_name, data, envelope) => {
    expect(delivered(data, envelope)).toBe(false);
  });
});

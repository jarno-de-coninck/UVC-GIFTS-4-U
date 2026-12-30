/**
 * Unit tests for the schemas of `transport.requested` (US-DHL-01 AC4) and
 * `shipment.registered` (US-DHL-02 AC3).
 *
 * Every test copies a valid request and breaks a single field, so each test
 * shows exactly which field makes a request invalid.
 *
 * @module tests/messaging/schemas
 */
import { describe, it, expect } from '@jest/globals';
import { DhlEvent, TransportRequestedEvent } from '../../src/messaging/schemas.js';
import { shipmentDelivered, shipmentInTransit, shipmentPickedUp, shipmentRegistered } from './fixtures.js';

const ORDER_ID = 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21';

/** A valid request from the warehouse to PRINTZ, as in the API Message Design. */
const transportRequested = () => ({
  event_id: '5f0c3a52-8a1e-4c7e-9a0e-2b1d7c9e4f11',
  event_type: 'transport.requested',
  event_version: 1,
  occurred_at: '2026-12-11T14:00:00Z',
  producer: 'WAREHOUSE',
  correlation_id: ORDER_ID,
  data: {
    request_id: '7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f',
    leg: 'WAREHOUSE_TO_PRINTZ',
    reference_type: 'ORDER',
    reference_id: ORDER_ID,
    origin: { street: 'Industrieweg 1', postal_code: '4331 AA', city: 'Middelburg', country: 'NL' },
    destination: { street: 'Printstraat 5', postal_code: '4331 BB', city: 'Middelburg', country: 'NL' },
    parcel: { weight_kg: 2.5, volume_cm3: 12000 },
    is_priority: false,
    requested_pickup_date: '2026-12-11T14:00:00Z',
  },
});

type Request = ReturnType<typeof transportRequested>;

/** The valid request with some fields of `data` replaced. */
const withData = (data: Partial<Record<keyof Request['data'] | 'order_id', unknown>>) => {
  const request = transportRequested();
  return { ...request, data: { ...request.data, ...data } };
};

const isValid = (request: unknown) => TransportRequestedEvent.safeParse(request).success;

describe('TransportRequestedEvent', () => {
  it('accepts a valid transport request', () => {
    expect(isValid(transportRequested())).toBe(true);
  });

  it.each([
    ['SUPPLIER_TO_WAREHOUSE', 'RESTOCK_ORDER', 'HK_EXPORT'],
    ['WAREHOUSE_TO_PRINTZ', 'ORDER', 'WAREHOUSE'],
    ['PRINTZ_TO_CUSTOMER', 'ORDER', 'PRINTZ'],
    ['CUSTOMER_TO_WAREHOUSE', 'RETURN', 'WEBSHOP'],
  ])('accepts the leg %s with reference type %s from %s', (leg, referenceType, producer) => {
    const request = { ...withData({ leg, reference_type: referenceType, order_id: ORDER_ID }), producer };

    expect(isValid(request)).toBe(true);
  });

  it('accepts a timestamp with milliseconds or a time zone offset', () => {
    expect(isValid(withData({ requested_pickup_date: '2026-12-11T14:00:00.000Z' }))).toBe(true);
    expect(isValid(withData({ requested_pickup_date: '2026-12-11T15:00:00+01:00' }))).toBe(true);
  });
});

describe('TransportRequestedEvent parcel (US-DHL-01 AC4)', () => {
  it.each(['weight_kg', 'volume_cm3'] as const)('rejects a request without %s', (field) => {
    const parcel: Record<string, unknown> = { ...transportRequested().data.parcel };
    delete parcel[field];

    expect(isValid(withData({ parcel }))).toBe(false);
  });

  it('rejects a request without a parcel', () => {
    const request = transportRequested();
    const data: Record<string, unknown> = { ...request.data };
    delete data.parcel;

    expect(isValid({ ...request, data })).toBe(false);
  });

  it.each([0, -1])('rejects a weight_kg of %s', (weight) => {
    expect(isValid(withData({ parcel: { weight_kg: weight, volume_cm3: 12000 } }))).toBe(false);
  });

  it.each([0, -1])('rejects a volume_cm3 of %s', (volume) => {
    expect(isValid(withData({ parcel: { weight_kg: 2.5, volume_cm3: volume } }))).toBe(false);
  });

  it('rejects a weight_kg sent as text', () => {
    expect(isValid(withData({ parcel: { weight_kg: '2.5', volume_cm3: 12000 } }))).toBe(false);
  });
});

describe('TransportRequestedEvent data', () => {
  it.each([
    'request_id',
    'leg',
    'reference_type',
    'reference_id',
    'origin',
    'destination',
    'is_priority',
    'requested_pickup_date',
  ] as const)('rejects a request without %s', (field) => {
    const request = transportRequested();
    const data: Record<string, unknown> = { ...request.data };
    delete data[field];

    expect(isValid({ ...request, data })).toBe(false);
  });

  it('rejects an unknown leg', () => {
    expect(isValid(withData({ leg: 'WAREHOUSE_TO_MOON' }))).toBe(false);
  });

  it('rejects an unknown reference_type', () => {
    expect(isValid(withData({ reference_type: 'INVOICE' }))).toBe(false);
  });

  it('rejects a reference_type that does not belong to the leg', () => {
    expect(isValid(withData({ reference_type: 'RESTOCK_ORDER' }))).toBe(false);
  });

  it('rejects a return without the order_id it belongs to', () => {
    expect(isValid(withData({ leg: 'CUSTOMER_TO_WAREHOUSE', reference_type: 'RETURN' }))).toBe(false);
  });

  it('rejects a reference_id that is not a uuid', () => {
    expect(isValid(withData({ reference_id: '12345' }))).toBe(false);
  });

  it('rejects a country that is not a 2-letter code', () => {
    const destination = { ...transportRequested().data.destination, country: 'Netherlands' };

    expect(isValid(withData({ destination }))).toBe(false);
  });

  it('rejects an address without a city', () => {
    const origin: Record<string, unknown> = { ...transportRequested().data.origin };
    delete origin.city;

    expect(isValid(withData({ origin }))).toBe(false);
  });

  it('rejects a requested_pickup_date that is not an ISO timestamp', () => {
    expect(isValid(withData({ requested_pickup_date: '11-12-2026 14:00' }))).toBe(false);
  });
});

describe('TransportRequestedEvent envelope', () => {
  it.each(['event_id', 'event_type', 'event_version', 'occurred_at', 'producer', 'correlation_id', 'data'])(
    'rejects a request without %s',
    (field) => {
      const request: Record<string, unknown> = transportRequested();
      delete request[field];

      expect(isValid(request)).toBe(false);
    },
  );

  it('rejects another event type', () => {
    expect(isValid({ ...transportRequested(), event_type: 'shipment.registered' })).toBe(false);
  });

  it('rejects an unknown event_version', () => {
    expect(isValid({ ...transportRequested(), event_version: 2 })).toBe(false);
  });

  it('rejects a producer that does not ask DHL for transport', () => {
    expect(isValid({ ...transportRequested(), producer: 'DHL' })).toBe(false);
  });
});

describe('ShipmentRegisteredEvent', () => {
  const isValidEvent = (event: unknown) => DhlEvent.safeParse(event).success;
  const withEventData = (data: Record<string, unknown>) => ({ ...shipmentRegistered(), data: { ...shipmentRegistered().data, ...data } });

  it('accepts a valid shipment.registered', () => {
    expect(isValidEvent(shipmentRegistered())).toBe(true);
  });

  it.each(['shipment_id', 'tracking_number', 'request_id', 'leg', 'reference_type', 'reference_id', 'is_redelivery', 'expected_delivery_date', 'van_type', 'van_count'])(
    'rejects an event without %s',
    (field) => {
      const data: Record<string, unknown> = { ...shipmentRegistered().data };
      delete data[field];

      expect(isValidEvent({ ...shipmentRegistered(), data })).toBe(false);
    },
  );

  it('rejects a tracking number in another format', () => {
    expect(isValidEvent(withEventData({ tracking_number: '12345' }))).toBe(false);
  });

  it.each([0, 1.5])('rejects a van_count of %s', (vanCount) => {
    expect(isValidEvent(withEventData({ van_count: vanCount }))).toBe(false);
  });

  it('rejects a producer other than DHL', () => {
    expect(isValidEvent({ ...shipmentRegistered(), producer: 'PRINTZ' })).toBe(false);
  });

  it('rejects an event type DHL does not publish', () => {
    expect(isValidEvent({ ...shipmentRegistered(), event_type: 'transport.requested' })).toBe(false);
  });
});

describe('shipment.picked_up, shipment.in_transit and shipment.delivered (US-DHL-04 AC1-AC3)', () => {
  const isValidEvent = (event: unknown) => DhlEvent.safeParse(event).success;

  it.each([
    ['shipment.picked_up', shipmentPickedUp],
    ['shipment.in_transit', shipmentInTransit],
    ['shipment.delivered', shipmentDelivered],
  ])('accepts a valid %s without a causation_id or van estimate', (_eventType, event) => {
    expect(isValidEvent(event())).toBe(true);
  });

  it.each([
    ['shipment.picked_up', shipmentPickedUp],
    ['shipment.in_transit', shipmentInTransit],
    ['shipment.delivered', shipmentDelivered],
  ])('rejects a %s without the tracking number or the order it belongs to (US-DHL-02 AC3)', (_eventType, event) => {
    for (const field of ['tracking_number', 'reference_id', 'leg']) {
      const data: Record<string, unknown> = { ...event().data };
      delete data[field];

      expect(isValidEvent({ ...event(), data })).toBe(false);
    }
  });

  it('rejects a shipment.picked_up without picked_up_at', () => {
    const data: Record<string, unknown> = { ...shipmentPickedUp().data };
    delete data.picked_up_at;

    expect(isValidEvent({ ...shipmentPickedUp(), data })).toBe(false);
  });

  it('rejects a shipment.delivered without delivered_at', () => {
    const data: Record<string, unknown> = { ...shipmentDelivered().data };
    delete data.delivered_at;

    expect(isValidEvent({ ...shipmentDelivered(), data })).toBe(false);
  });

  it('accepts a shipment.in_transit with a location, but not an empty one', () => {
    const withLocation = (location: string) => ({ ...shipmentInTransit(), data: { ...shipmentInTransit().data, location } });

    expect(isValidEvent(withLocation('Utrecht'))).toBe(true);
    expect(isValidEvent(withLocation(''))).toBe(false);
  });
});

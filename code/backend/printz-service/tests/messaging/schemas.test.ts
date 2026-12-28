/**
 * Unit tests for the schemas of the events PRINTZ publishes (US-PZ-16 AC2).
 *
 * Each test breaks one field of a valid event, so it shows exactly which
 * field makes an event break the shared event contract.
 *
 * @module tests/messaging/schemas
 */
import { describe, it, expect } from '@jest/globals';
import { PrintzEvent } from '../../src/messaging/schemas.js';
import {
  printCompleted,
  printDelayed,
  printFailed,
  printReadyToShip,
  printRequested,
  printStarted,
  transportRequested,
} from './fixtures.js';

const OTHER_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

const isValid = (event: unknown) => PrintzEvent.safeParse(event).success;

/** The event with some of its data fields changed. */
const withData = <Event extends { data: object }>(event: Event, data: Record<string, unknown>) => ({
  ...event,
  data: { ...event.data, ...data },
});

/** The event with one data field removed. */
const withoutData = <Event extends { data: object }>(event: Event, field: string) => {
  const data: Record<string, unknown> = { ...event.data };
  delete data[field];
  return { ...event, data };
};

describe('PrintzEvent', () => {
  it.each([
    ['print.started', printStarted()],
    ['print.completed', printCompleted()],
    ['print.ready_to_ship', printReadyToShip()],
    ['print.delayed', printDelayed()],
    ['print.failed', printFailed()],
    ['transport.requested', transportRequested()],
  ])('accepts a valid %s event', (_eventType, event) => {
    expect(isValid(event)).toBe(true);
  });

  it('rejects an event type PRINTZ does not publish', () => {
    expect(isValid({ ...printStarted(), event_type: 'shipment.delivered' })).toBe(false);
  });

  it('is not the print.requested PRINTZ receives', () => {
    expect(isValid(printRequested())).toBe(false);
  });
});

describe('envelope', () => {
  it.each(['event_id', 'event_type', 'event_version', 'occurred_at', 'producer', 'correlation_id', 'data'])(
    'rejects an event without %s',
    (field) => {
      const event: Record<string, unknown> = printStarted();
      delete event[field];

      expect(isValid(event)).toBe(false);
    },
  );

  it('accepts an optional causation_id', () => {
    expect(isValid({ ...printStarted(), causation_id: OTHER_ID })).toBe(true);
  });

  it('rejects an event_id that is not a uuid', () => {
    expect(isValid({ ...printStarted(), event_id: '12345' })).toBe(false);
  });

  it('rejects a producer other than PRINTZ', () => {
    expect(isValid({ ...printStarted(), producer: 'WAREHOUSE' })).toBe(false);
  });

  it('rejects an occurred_at that is not an ISO timestamp', () => {
    expect(isValid({ ...printStarted(), occurred_at: '16-12-2026 09:00' })).toBe(false);
  });

  it('rejects an unknown event_version', () => {
    expect(isValid({ ...printStarted(), event_version: 2 })).toBe(false);
  });

  it('rejects a correlation_id that is not the order_id', () => {
    expect(isValid({ ...printStarted(), correlation_id: OTHER_ID })).toBe(false);
  });
});

describe('PrintJobBase', () => {
  it.each(['print_job_id', 'order_id', 'is_reprint'])('rejects a print event without %s', (field) => {
    expect(isValid(withoutData(printCompleted(), field))).toBe(false);
  });
});

describe('print.started', () => {
  it('rejects an event without expected_ready_date', () => {
    expect(isValid(withoutData(printStarted(), 'expected_ready_date'))).toBe(false);
  });
});

describe('print.completed', () => {
  it.each([0, -1, 2.5])('rejects a quantity_printed of %p', (quantity) => {
    expect(isValid(withData(printCompleted(), { quantity_printed: quantity }))).toBe(false);
  });
});

describe('print.ready_to_ship', () => {
  it('rejects an event without a parcel', () => {
    expect(isValid(withoutData(printReadyToShip(), 'parcel'))).toBe(false);
  });

  it('rejects a parcel with a weight of 0', () => {
    expect(isValid(withData(printReadyToShip(), { parcel: { weight_kg: 0, volume_cm3: 4100 } }))).toBe(false);
  });

  it('rejects an event without ready_at', () => {
    expect(isValid(withoutData(printReadyToShip(), 'ready_at'))).toBe(false);
  });
});

describe('print.delayed', () => {
  const withException = (exception: Record<string, unknown>) =>
    withData(printDelayed(), { exception: { ...printDelayed().data.exception, ...exception } });

  it('rejects a delay without a revised_date', () => {
    const event = printDelayed();
    const exception: Record<string, unknown> = { ...event.data.exception };
    delete exception.revised_date;

    expect(isValid(withData(event, { exception }))).toBe(false);
  });

  it('rejects an exception type other than MACHINE_BREAKDOWN', () => {
    expect(isValid(withException({ exception_type: 'PRINT_FAILED' }))).toBe(false);
  });

  it('rejects a machine breakdown that is not a TIME problem', () => {
    expect(isValid(withException({ problem_dimension: 'QUALITY' }))).toBe(false);
  });

  it('rejects an empty reason', () => {
    expect(isValid(withException({ reason: '' }))).toBe(false);
  });
});

describe('print.failed', () => {
  const withException = (exception: Record<string, unknown>) =>
    withData(printFailed(), { exception: { ...printFailed().data.exception, ...exception } });

  it('rejects an exception type other than PRINT_FAILED', () => {
    expect(isValid(withException({ exception_type: 'MACHINE_BREAKDOWN' }))).toBe(false);
  });

  it('rejects a failed print that is not a QUALITY problem', () => {
    expect(isValid(withException({ problem_dimension: 'TIME' }))).toBe(false);
  });

  it('rejects a failed print without an exception', () => {
    expect(isValid(withoutData(printFailed(), 'exception'))).toBe(false);
  });
});

describe('transport.requested', () => {
  it('rejects a leg other than PRINTZ_TO_CUSTOMER', () => {
    expect(isValid(withData(transportRequested(), { leg: 'WAREHOUSE_TO_PRINTZ' }))).toBe(false);
  });

  it('rejects a reference_type other than ORDER', () => {
    expect(isValid(withData(transportRequested(), { reference_type: 'RETURN' }))).toBe(false);
  });

  it('rejects a correlation_id that is not the reference_id', () => {
    expect(isValid({ ...transportRequested(), correlation_id: OTHER_ID })).toBe(false);
  });

  it('rejects a destination with a country that is not a 2-letter code', () => {
    const event = transportRequested();

    expect(isValid(withData(event, { destination: { ...event.data.destination, country: 'Netherlands' } }))).toBe(false);
  });

  it.each(['request_id', 'origin', 'destination', 'parcel', 'is_priority', 'requested_pickup_date'])(
    'rejects a transport request without %s',
    (field) => {
      expect(isValid(withoutData(transportRequested(), field))).toBe(false);
    },
  );
});

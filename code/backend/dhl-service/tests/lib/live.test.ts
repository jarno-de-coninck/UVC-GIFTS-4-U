/**
 * Tests for the live updates of the shipments table (US-DHL-05 AC2).
 *
 * The last one uses a real, migrated SQLite test database, so it proves that
 * saving a shipment really reaches an open table.
 *
 * @module tests/lib/live
 */
import { randomUUID } from 'node:crypto';
import { describe, it, expect, jest, beforeAll, afterAll } from '@jest/globals';
import { TransportRequestConsumer } from '../../src/consumers/TransportRequestConsumer.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { notifyShipmentsChanged, subscribe } from '../../src/lib/live.js';
import { advanceShipment } from '../../src/shipments/advanceShipment.js';
import { createTestDatabase } from '../helpers/testDatabase.js';

/** An open connection that records what was written; `close` acts as the browser leaving the page. */
function openConnection() {
  let onClose = () => {};
  const connection = {
    writeHead: jest.fn(),
    flushHeaders: jest.fn(),
    write: jest.fn(),
    on: (_event: 'close', listener: () => void) => {
      onClose = listener;
    },
  };
  return { connection, close: () => onClose() };
}

/** Tests for subscribing to and sending live updates. */
describe('live updates', () => {
  it('opens an event stream', () => {
    const { connection, close } = openConnection();

    subscribe(connection);

    expect(connection.writeHead).toHaveBeenCalledWith(200, expect.objectContaining({ 'Content-Type': 'text/event-stream' }));
    expect(connection.flushHeaders).toHaveBeenCalled();
    close();
  });

  it('notifies every open table, and not one that was closed', () => {
    const first = openConnection();
    const second = openConnection();
    subscribe(first.connection);
    subscribe(second.connection);
    first.close();

    notifyShipmentsChanged();

    expect(first.connection.write).not.toHaveBeenCalled();
    expect(second.connection.write).toHaveBeenCalledWith('data: shipments-changed\n\n');
    second.close();
  });
});

/** Tests that every saved change sends a live update. */
describe('changes that reach an open table', () => {
  let prisma: PrismaClient;

  /** A valid transport.requested from PRINTZ to a customer. */
  const transportRequested = () => {
    const orderId = randomUUID();
    return {
      event_id: randomUUID(),
      event_type: 'transport.requested',
      event_version: 1,
      occurred_at: '2026-12-11T14:00:00Z',
      producer: 'PRINTZ',
      correlation_id: orderId,
      data: {
        request_id: randomUUID(),
        leg: 'PRINTZ_TO_CUSTOMER',
        reference_type: 'ORDER',
        reference_id: orderId,
        origin: { street: 'Printstraat 5', postal_code: '4331 BB', city: 'Middelburg', country: 'NL' },
        destination: { street: 'Hoofdstraat 10', postal_code: '3511 CD', city: 'Utrecht', country: 'NL' },
        parcel: { weight_kg: 2.5, volume_cm3: 12000 },
        is_priority: false,
        requested_pickup_date: '2026-12-11T14:00:00Z',
      },
    };
  };

  beforeAll(async () => {
    createTestDatabase('test-live');
    // Imported after the test database is created, because prisma.ts reads DATABASE_URL on load
    prisma = (await import('../../src/lib/prisma.js')).prisma;
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await prisma.$disconnect();
  });

  it('sends one for a new transport request and one for every advance, but not for a refused one', async () => {
    const { connection, close } = openConnection();
    subscribe(connection);

    const shipment = await new TransportRequestConsumer(prisma).handle(transportRequested());
    expect(connection.write).toHaveBeenCalledTimes(1);

    for (let step = 0; step < 3; step++) await advanceShipment(prisma, shipment!.trackingNumber);
    expect(connection.write).toHaveBeenCalledTimes(4);

    await advanceShipment(prisma, shipment!.trackingNumber);
    expect(connection.write).toHaveBeenCalledTimes(4);
    close();
  });
});

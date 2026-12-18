import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeAll, beforeEach, afterAll, jest } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import {
  PriorityTier,
  ReservationStatus,
  RestockStatus,
  RestockTrigger,
} from '../../src/generated/prisma/client.js';
import { EventPublisher, type MessageSender } from '../../src/messaging/EventPublisher.js';
import { OutboxRelay } from '../../src/messaging/OutboxRelay.js';
import type { OrderReceivedEvent } from '../../src/messaging/incomingSchemas.js';
import { EXCHANGE, RoutingKey } from '../../src/messaging/topology.js';

type TestOrderItem = {
  sku: string;
  quantity: number;
  personalisation?: OrderReceivedEvent['data']['items'][number]['personalisation'];
};

function makeOrderReceived(
  items: TestOrderItem[],
  overrides: Partial<OrderReceivedEvent['data']> = {},
): OrderReceivedEvent {
  const orderId = overrides.order_id ?? randomUUID();
  return {
    event_id: randomUUID(),
    event_type: RoutingKey.ORDER_RECEIVED,
    event_version: 1,
    occurred_at: '2026-12-09T13:00:00Z',
    producer: 'WEBSHOP',
    correlation_id: orderId,
    data: {
      order_id: orderId,
      order_number: 'G4U-2026-000123',
      is_priority: false,
      items: items.map((item) => ({
        order_item_id: randomUUID(),
        sku: item.sku,
        quantity: item.quantity,
        ...(item.personalisation ? { personalisation: item.personalisation } : {}),
      })),
      delivery_address: {
        street: 'Dorpsstraat 12',
        postal_code: '1234 AB',
        city: 'Utrecht',
        country: 'NL',
      },
      promised_delivery_date: '2026-12-21T17:00:00Z',
      ...overrides,
    },
  };
}

describe('reservationService', () => {
  let prisma: PrismaClient;
  let reserveOrder: typeof import('../../src/services/reservationService.js').reserveOrder;

  beforeAll(async () => {
    createTestDatabase('test-order-reservation');
    const prismaMod = await import('../../src/lib/prisma.js');
    const serviceMod = await import('../../src/services/reservationService.js');
    prisma = prismaMod.prisma;
    reserveOrder = serviceMod.reserveOrder;
  });

  beforeEach(async () => {
    await prisma.outboxEvent.deleteMany();
    await prisma.restockOrder.deleteMany();
    await prisma.stockReservation.deleteMany();
    await prisma.seasonalThreshold.deleteMany();
    await prisma.inventoryItem.deleteMany();
    const { seedInventory } = await import('../../prisma/seed.js');
    await seedInventory(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('AC1 & AC2: reserves stock and queues a valid stock.reserved event in the outbox', async () => {
    const sender: MessageSender = { send: jest.fn(async () => {}) };
    const relay = new OutboxRelay(prisma, new EventPublisher(sender));
    const event = makeOrderReceived([{ sku: 'MUG-WHT-330ML-001', quantity: 15 }], {
      is_priority: true,
    });

    const result = await reserveOrder(event, prisma);

    expect(result.status).toBe('RESERVED');
    if (result.status !== 'RESERVED') return;

    const reservations = await prisma.stockReservation.findMany({
      where: { orderId: event.data.order_id },
    });
    expect(reservations).toHaveLength(1);
    expect(reservations[0]).toMatchObject({
      orderId: event.data.order_id,
      sku: 'MUG-WHT-330ML-001',
      quantity: 15,
      priorityTier: PriorityTier.B2B,
      status: ReservationStatus.ACTIVE,
    });

    expect(result.event.correlation_id).toBe(event.data.order_id);
    expect(result.event.causation_id).toBe(event.event_id);
    expect(result.event.data.items).toEqual([
      { reservation_id: reservations[0].reservationId, sku: 'MUG-WHT-330ML-001', quantity: 15 },
    ]);

    const pendingOutbox = await prisma.outboxEvent.findUniqueOrThrow({
      where: { eventId: result.event.event_id },
    });
    expect(pendingOutbox.publishedAt).toBeNull();

    expect(await relay.runOnce()).toBe(1);
    expect(sender.send).toHaveBeenCalledWith(EXCHANGE, RoutingKey.STOCK_RESERVED, result.event);
  });

  it('AC3: creates a reservation per SKU for a multi-SKU order', async () => {
    const event = makeOrderReceived([
      { sku: 'MUG-WHT-330ML-001', quantity: 5 },
      { sku: 'TSH-WHT-M-001', quantity: 10 },
      { sku: 'PHC-BLK-IP15-001', quantity: 3 },
    ]);

    const result = await reserveOrder(event, prisma);

    expect(result.status).toBe('RESERVED');
    if (result.status !== 'RESERVED') return;

    const reservations = await prisma.stockReservation.findMany({
      where: { orderId: event.data.order_id },
      orderBy: { sku: 'asc' },
    });
    expect(reservations).toHaveLength(3);
    expect(reservations.map((r) => ({ sku: r.sku, quantity: r.quantity }))).toEqual([
      { sku: 'MUG-WHT-330ML-001', quantity: 5 },
      { sku: 'PHC-BLK-IP15-001', quantity: 3 },
      { sku: 'TSH-WHT-M-001', quantity: 10 },
    ]);
    expect(result.event.data.items).toHaveLength(3);
  });

  it('US-WH-07 AC1 & AC2: creates no reservations and publishes one stock.out_of_stock event per short SKU', async () => {
    const openRestockId = randomUUID();
    await prisma.restockOrder.create({
      data: {
        restockOrderId: openRestockId,
        sku: 'STF-BRN-S-001',
        quantityOrdered: 150,
        triggerType: RestockTrigger.AUTOMATIC,
        status: RestockStatus.ORDERED,
      },
    });
    // Received restock order should not be linked as open
    await prisma.restockOrder.create({
      data: {
        restockOrderId: randomUUID(),
        sku: 'MUG-WHT-330ML-001',
        quantityOrdered: 100,
        quantityReceived: 100,
        triggerType: RestockTrigger.AUTOMATIC,
        status: RestockStatus.RECEIVED,
      },
    });

    const sender: MessageSender = { send: jest.fn(async () => {}) };
    const relay = new OutboxRelay(prisma, new EventPublisher(sender));
    const event = makeOrderReceived([
      { sku: 'MUG-WHT-330ML-001', quantity: 500 },
      { sku: 'STF-BRN-S-001', quantity: 999 },
      { sku: 'TSH-WHT-M-001', quantity: 5 },
    ]);

    const result = await reserveOrder(event, prisma);

    expect(result.status).toBe('INSUFFICIENT_STOCK');
    if (result.status !== 'INSUFFICIENT_STOCK') return;

    expect(result.shortages).toEqual([
      { sku: 'MUG-WHT-330ML-001', quantity_requested: 500, quantity_available: 110 },
      { sku: 'STF-BRN-S-001', quantity_requested: 999, quantity_available: 65 },
    ]);
    expect(result.events).toHaveLength(2);
    expect(result.events[0].data).toMatchObject({
      order_id: event.data.order_id,
      sku: 'MUG-WHT-330ML-001',
      quantity_requested: 500,
      quantity_available: 110,
      exception: {
        exception_type: 'OUT_OF_STOCK',
        problem_dimension: 'QUANTITY',
      },
    });
    expect(result.events[0].data.restock_order_id).toBeUndefined();
    expect(result.events[1].data.restock_order_id).toBe(openRestockId);

    // No reservations were saved for any SKU, including TSH-WHT-M-001 which had enough stock
    expect(await prisma.stockReservation.count()).toBe(0);

    // OutboxRelay validates and publishes both stock.out_of_stock events to gifts4u.events
    expect(await relay.runOnce()).toBe(2);
    expect(sender.send).toHaveBeenCalledWith(
      EXCHANGE,
      RoutingKey.STOCK_OUT_OF_STOCK,
      result.events[0],
    );
    expect(sender.send).toHaveBeenCalledWith(
      EXCHANGE,
      RoutingKey.STOCK_OUT_OF_STOCK,
      result.events[1],
    );

    // Duplicate redelivery of the same order.received does not enqueue duplicate out-of-stock events
    const duplicate = await reserveOrder(event, prisma);
    expect(duplicate.status).toBe('DUPLICATE');
    expect(await prisma.outboxEvent.count()).toBe(2);
  });

  it('skips duplicate order.received events for the same order_id', async () => {
    const event = makeOrderReceived([{ sku: 'MUG-WHT-330ML-001', quantity: 10 }]);

    const first = await reserveOrder(event, prisma);
    const second = await reserveOrder(event, prisma);

    expect(first.status).toBe('RESERVED');
    expect(second.status).toBe('DUPLICATE');
    expect(await prisma.stockReservation.count({ where: { orderId: event.data.order_id } })).toBe(1);
    expect(await prisma.outboxEvent.count()).toBe(1);
  });

  it('US-WH-08 AC1/AC2/AC3: enqueues valid print.requested and transport.requested for personalised B2B orders', async () => {
    const sender: MessageSender = { send: jest.fn(async () => {}) };
    const relay = new OutboxRelay(prisma, new EventPublisher(sender));
    const event = makeOrderReceived(
      [
        {
          sku: 'MUG-WHT-330ML-001',
          quantity: 4,
          personalisation: { type: 'LOGO', asset_url: 'https://cdn.gifts4u.local/logo.png' },
        },
        {
          sku: 'TSH-WHT-M-001',
          quantity: 2,
          personalisation: { type: 'TEXT', text: 'Team 7' },
        },
      ],
      { is_priority: true, order_number: 'G4U-2026-000456' },
    );

    const result = await reserveOrder(event, prisma);

    expect(result.status).toBe('RESERVED');
    if (result.status !== 'RESERVED') return;

    expect(result.printCommand).toBeDefined();
    expect(result.transportCommand).toBeDefined();
    expect(result.printCommand?.data).toMatchObject({
      order_id: event.data.order_id,
      order_number: 'G4U-2026-000456',
      is_priority: true,
      is_reprint: false,
      ship_to: event.data.delivery_address,
    });
    expect(result.printCommand?.data.items).toHaveLength(2);
    expect(result.printCommand?.data.items[0].personalisation).toEqual({
      type: 'LOGO',
      asset_url: 'https://cdn.gifts4u.local/logo.png',
    });
    expect(result.printCommand?.data.items[1].personalisation).toEqual({
      type: 'TEXT',
      text: 'Team 7',
    });

    expect(result.transportCommand?.data).toMatchObject({
      leg: 'WAREHOUSE_TO_PRINTZ',
      reference_type: 'ORDER',
      reference_id: event.data.order_id,
      is_priority: true,
      origin: { city: 'Zierikzee', country: 'NL' },
      destination: { city: 'Middelburg', country: 'NL' },
    });
    expect(result.transportCommand?.data.parcel.weight_kg).toBeGreaterThan(0);
    expect(result.transportCommand?.data.parcel.volume_cm3).toBeGreaterThan(0);

    expect(await relay.runOnce()).toBe(3);
    expect(sender.send).toHaveBeenCalledWith(EXCHANGE, RoutingKey.STOCK_RESERVED, result.event);
    expect(sender.send).toHaveBeenCalledWith(
      EXCHANGE,
      RoutingKey.PRINT_REQUESTED,
      result.printCommand,
    );
    expect(sender.send).toHaveBeenCalledWith(
      EXCHANGE,
      RoutingKey.TRANSPORT_REQUESTED,
      result.transportCommand,
    );
  });

  it('US-WH-08 AC3: sets is_priority false on print.requested and transport.requested for B2C orders', async () => {
    const event = makeOrderReceived(
      [
        {
          sku: 'MUG-WHT-330ML-001',
          quantity: 1,
          personalisation: { type: 'TEXT', text: 'Happy birthday' },
        },
      ],
      { is_priority: false },
    );

    const result = await reserveOrder(event, prisma);

    expect(result.status).toBe('RESERVED');
    if (result.status !== 'RESERVED') return;

    expect(result.printCommand?.data.is_priority).toBe(false);
    expect(result.transportCommand?.data.is_priority).toBe(false);
  });
});

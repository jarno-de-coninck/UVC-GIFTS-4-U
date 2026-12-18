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
import { EXCHANGE, RoutingKey } from '../../src/messaging/topology.js';

describe('CommandConsumer (warehouse.commands)', () => {
  let prisma: PrismaClient;
  let CommandConsumer: typeof import('../../src/consumers/CommandConsumer.js').CommandConsumer;
  let reserveOrder: typeof import('../../src/services/reservationService.js').reserveOrder;

  beforeAll(async () => {
    createTestDatabase('test-command-consumer');
    const prismaMod = await import('../../src/lib/prisma.js');
    const consumerMod = await import('../../src/consumers/CommandConsumer.js');
    const reservationMod = await import('../../src/services/reservationService.js');
    prisma = prismaMod.prisma;
    CommandConsumer = consumerMod.CommandConsumer;
    reserveOrder = reservationMod.reserveOrder;
  });

  beforeEach(async () => {
    await prisma.outboxEvent.deleteMany();
    await prisma.stockMovement.deleteMany();
    await prisma.restockOrder.deleteMany();
    await prisma.stockReservation.deleteMany();
    await prisma.warehouseOrder.deleteMany();
    await prisma.seasonalThreshold.deleteMany();
    await prisma.inventoryItem.deleteMany();
    const { seedInventory } = await import('../../prisma/seed.js');
    await seedInventory(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('handles restock.extra.requested by creating a MANUAL restock order and publishing restock.ordered with action_id', async () => {
    const actionId = randomUUID();
    const commandEventId = randomUUID();
    const consumer = new CommandConsumer(prisma);

    const result = await consumer.handle({
      event_id: commandEventId,
      event_type: RoutingKey.RESTOCK_EXTRA_REQUESTED,
      event_version: 1,
      occurred_at: '2026-12-15T12:00:00Z',
      producer: 'CONTROL_TOWER',
      correlation_id: actionId,
      data: {
        action_id: actionId,
        sku: 'MUG-WHT-330ML-001',
        quantity: 120,
        reason: 'Christmas rush',
      },
    });

    expect(result).toMatchObject({ status: 'ORDERED' });
    const orders = await prisma.restockOrder.findMany({ where: { sku: 'MUG-WHT-330ML-001' } });
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({
      quantityOrdered: 120,
      triggerType: RestockTrigger.MANUAL,
      status: RestockStatus.ORDERED,
    });

    const sender: MessageSender = { send: jest.fn(async () => {}) };
    const relay = new OutboxRelay(prisma, new EventPublisher(sender));
    expect(await relay.runOnce()).toBe(1);
    expect(sender.send).toHaveBeenCalledWith(
      EXCHANGE,
      RoutingKey.RESTOCK_ORDERED,
      expect.objectContaining({
        causation_id: commandEventId,
        correlation_id: orders[0].restockOrderId,
        data: expect.objectContaining({
          restock_order_id: orders[0].restockOrderId,
          sku: 'MUG-WHT-330ML-001',
          quantity_ordered: 120,
          trigger_type: 'MANUAL',
          action_id: actionId,
        }),
      }),
    );

    // Duplicate redelivery is skipped
    const duplicate = await consumer.handle({
      event_id: commandEventId,
      event_type: RoutingKey.RESTOCK_EXTRA_REQUESTED,
      event_version: 1,
      occurred_at: '2026-12-15T12:00:00Z',
      producer: 'CONTROL_TOWER',
      correlation_id: actionId,
      data: {
        action_id: actionId,
        sku: 'MUG-WHT-330ML-001',
        quantity: 120,
        reason: 'Christmas rush',
      },
    });
    expect(duplicate).toEqual({ status: 'DUPLICATE' });
    expect(await prisma.restockOrder.count({ where: { sku: 'MUG-WHT-330ML-001' } })).toBe(1);
  });

  it('handles reprint.requested using stored order number, customer ship_to and personalisation', async () => {
    const actionId = randomUUID();
    const orderId = randomUUID();
    const orderItemId = randomUUID();
    const commandEventId = randomUUID();
    const customerAddress = {
      street: 'Kerkstraat 12',
      postal_code: '4331 AA',
      city: 'Middelburg',
      country: 'NL',
    };
    const originalPersonalisation = {
      type: 'LOGO' as const,
      asset_url: 'https://assets.gifts4u.nl/logos/acme.png',
    };

    // Original order arrives first so the warehouse stores its print details
    await reserveOrder(
      {
        event_id: randomUUID(),
        event_type: RoutingKey.ORDER_RECEIVED,
        event_version: 1,
        occurred_at: '2026-12-15T10:00:00Z',
        producer: 'WEBSHOP',
        correlation_id: orderId,
        data: {
          order_id: orderId,
          order_number: 'G4U-2026-1042',
          is_priority: true,
          items: [
            {
              order_item_id: orderItemId,
              sku: 'MUG-WHT-330ML-001',
              quantity: 2,
              personalisation: originalPersonalisation,
            },
          ],
          delivery_address: customerAddress,
          promised_delivery_date: '2026-12-20T12:00:00Z',
        },
      },
      prisma,
    );
    await prisma.outboxEvent.deleteMany();

    const consumer = new CommandConsumer(prisma);
    const result = await consumer.handle({
      event_id: commandEventId,
      event_type: RoutingKey.REPRINT_REQUESTED,
      event_version: 1,
      occurred_at: '2026-12-15T12:10:00Z',
      producer: 'CONTROL_TOWER',
      correlation_id: orderId,
      data: {
        action_id: actionId,
        order_id: orderId,
        order_item_id: orderItemId,
        sku: 'MUG-WHT-330ML-001',
        quantity: 2,
        reason: 'Print was smudged',
      },
    });

    expect(result).toMatchObject({ status: 'REPRINT_QUEUED' });
    expect(await prisma.stockReservation.count({ where: { orderId } })).toBe(2);

    const sender: MessageSender = { send: jest.fn(async () => {}) };
    const relay = new OutboxRelay(prisma, new EventPublisher(sender));
    expect(await relay.runOnce()).toBe(3);
    expect(sender.send).toHaveBeenCalledWith(
      EXCHANGE,
      RoutingKey.PRINT_REQUESTED,
      expect.objectContaining({
        causation_id: commandEventId,
        correlation_id: orderId,
        data: expect.objectContaining({
          order_id: orderId,
          order_number: 'G4U-2026-1042',
          is_priority: true,
          is_reprint: true,
          action_id: actionId,
          ship_to: customerAddress,
          items: [
            {
              order_item_id: orderItemId,
              sku: 'MUG-WHT-330ML-001',
              quantity: 2,
              personalisation: originalPersonalisation,
            },
          ],
        }),
      }),
    );
    expect(sender.send).toHaveBeenCalledWith(
      EXCHANGE,
      RoutingKey.TRANSPORT_REQUESTED,
      expect.objectContaining({
        causation_id: commandEventId,
        data: expect.objectContaining({
          leg: 'WAREHOUSE_TO_PRINTZ',
          reference_type: 'ORDER',
          reference_id: orderId,
          is_priority: true,
        }),
      }),
    );
  });

  it('returns ORDER_NOT_FOUND when reprint.requested references an unknown order', async () => {
    const consumer = new CommandConsumer(prisma);
    const result = await consumer.handle({
      event_id: randomUUID(),
      event_type: RoutingKey.REPRINT_REQUESTED,
      event_version: 1,
      occurred_at: '2026-12-15T12:12:00Z',
      producer: 'CONTROL_TOWER',
      correlation_id: randomUUID(),
      data: {
        action_id: randomUUID(),
        order_id: randomUUID(),
        order_item_id: randomUUID(),
        sku: 'MUG-WHT-330ML-001',
        quantity: 1,
        reason: 'Print was smudged',
      },
    });

    expect(result).toEqual({ status: 'ORDER_NOT_FOUND' });
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('handles order.priority_changed by updating active reservations and stored order priority', async () => {
    const orderId = randomUUID();
    await prisma.warehouseOrder.create({
      data: {
        orderId,
        orderNumber: 'G4U-2026-1099',
        isPriority: false,
        shipToJson: JSON.stringify({
          street: 'Kerkstraat 1',
          postal_code: '4331 AA',
          city: 'Middelburg',
          country: 'NL',
        }),
        itemsJson: '[]',
        promisedDeliveryDate: new Date('2026-12-20T12:00:00Z'),
      },
    });
    await prisma.stockReservation.create({
      data: {
        orderId,
        sku: 'MUG-WHT-330ML-001',
        quantity: 3,
        priorityTier: PriorityTier.B2C,
        status: ReservationStatus.ACTIVE,
      },
    });

    const consumer = new CommandConsumer(prisma);
    const updatedCount = await consumer.handle({
      event_id: randomUUID(),
      event_type: RoutingKey.ORDER_PRIORITY_CHANGED,
      event_version: 1,
      occurred_at: '2026-12-15T12:15:00Z',
      producer: 'CONTROL_TOWER',
      correlation_id: orderId,
      data: {
        order_id: orderId,
        is_priority: true,
      },
    });

    expect(updatedCount).toBe(1);
    const afterReservation = await prisma.stockReservation.findFirstOrThrow({ where: { orderId } });
    expect(afterReservation.priorityTier).toBe(PriorityTier.B2B);
    const afterOrder = await prisma.warehouseOrder.findUniqueOrThrow({ where: { orderId } });
    expect(afterOrder.isPriority).toBe(true);
  });
});

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';

/** Every table of the webshop ERD (products/erd.md) with its columns, plus the outbox. */
const TABLES: Record<string, string[]> = {
  customer: ['customer_id', 'email', 'password_hash', 'full_name', 'customer_type', 'company_name', 'created_at'],
  product: ['sku', 'name', 'description', 'unit_price', 'cached_stock_level', 'stock_updated_at'],
  order: [
    'order_id',
    'order_number',
    'customer_id',
    'status',
    'payment_method',
    'payment_status',
    'delivery_street',
    'delivery_postal_code',
    'delivery_city',
    'delivery_country',
    'estimated_delivery_date',
    'created_at',
  ],
  order_item: [
    'order_item_id',
    'order_id',
    'sku',
    'quantity',
    'unit_price',
    'personalisation_type',
    'personalisation_text',
    'personalisation_asset_url',
  ],
  return_request: ['return_id', 'order_item_id', 'reason', 'customer_notes', 'status', 'resolution', 'created_at'],
  customer_notification: ['notification_id', 'order_id', 'event_type', 'channel', 'message', 'sent_at'],
  outbox_event: ['event_id', 'event_type', 'correlation_id', 'payload', 'published_at', 'created_at'],
};

describe('order tables of the webshop database (US-WS-21 AC1)', () => {
  let prisma: PrismaClient;
  let sku: string;

  beforeAll(async () => {
    createTestDatabase('test-order-tables');
    prisma = (await import('../../src/lib/prisma.js')).prisma;
    sku = (await prisma.product.findFirstOrThrow()).sku;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  /** Saves an order of a new guest with one personalised item. */
  const createOrder = (orderNumber: string, itemSku = sku) =>
    prisma.order.create({
      data: {
        orderNumber,
        customer: { create: { email: `${orderNumber}@example.com`, fullName: 'Test Guest', customerType: 'B2C' } },
        paymentMethod: 'IDEAL',
        paymentStatus: 'PAID',
        deliveryStreet: 'Teststraat 1',
        deliveryPostalCode: '1234 AB',
        deliveryCity: 'Middelburg',
        deliveryCountry: 'NL',
        estimatedDeliveryDate: new Date('2026-12-27T12:00:00Z'),
        items: {
          create: [
            { sku: itemSku, quantity: 2, unitPrice: 14.95, personalisationType: 'TEXT', personalisationText: 'Hello' },
          ],
        },
      },
      include: { customer: true, items: true },
    });

  it.each(Object.entries(TABLES))('has the table %s with the columns of the ERD', async (table, columns) => {
    const rows = await prisma.$queryRawUnsafe<{ name: string }[]>(`SELECT name FROM pragma_table_info('${table}')`);

    expect(rows.map((row) => row.name).sort()).toEqual([...columns].sort());
  });

  it('saves an order with its customer and items', async () => {
    const order = await createOrder('G4U-2026-000001');

    expect(order.status).toBe('ORDER_RECEIVED');
    // A guest checkout has no password
    expect(order.customer.passwordHash).toBeNull();
    expect(order.items).toHaveLength(1);
    expect(order.items[0]).toMatchObject({ sku, quantity: 2, personalisationText: 'Hello', personalisationAssetUrl: null });
    expect(order.items[0].unitPrice.toNumber()).toBe(14.95);
  });

  it('refuses an order item for a SKU that is not in the catalogue', async () => {
    await expect(createOrder('G4U-2026-000002', 'NOPE-999')).rejects.toMatchObject({ code: 'P2003' });
  });

  it('refuses a second order with the same order number', async () => {
    const order = await createOrder('G4U-2026-000003');

    await expect(
      prisma.order.create({
        data: {
          orderNumber: order.orderNumber,
          customerId: order.customerId,
          paymentMethod: order.paymentMethod,
          paymentStatus: order.paymentStatus,
          deliveryStreet: order.deliveryStreet,
          deliveryPostalCode: order.deliveryPostalCode,
          deliveryCity: order.deliveryCity,
          deliveryCountry: order.deliveryCountry,
          estimatedDeliveryDate: order.estimatedDeliveryDate,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('saves a return of an order item and a notification about an order', async () => {
    const order = await createOrder('G4U-2026-000004');

    const returnRequest = await prisma.returnRequest.create({
      data: { orderItemId: order.items[0].orderItemId, reason: 'DAMAGED' },
    });
    const notification = await prisma.customerNotification.create({
      data: { orderId: order.orderId, eventType: 'SHIPPED', message: 'Your order is on its way' },
    });

    expect(returnRequest).toMatchObject({ status: 'REQUESTED', resolution: null });
    expect(notification).toMatchObject({ channel: 'EMAIL', sentAt: null });
  });

  it('saves an outbox message that is not published yet', async () => {
    const event = await prisma.outboxEvent.create({
      data: { eventType: 'order.received', correlationId: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21', payload: { quantity: 2 } },
    });

    expect(event).toMatchObject({ payload: { quantity: 2 }, publishedAt: null });
  });
});

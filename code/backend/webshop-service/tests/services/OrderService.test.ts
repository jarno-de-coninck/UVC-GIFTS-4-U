import { describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals';
import { createTestDatabase } from '../helpers/testDatabase.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import type { OrderService } from '../../src/services/OrderService.js';
import { ValidationError } from '../../src/lib/errors.js';

const MUG = 'MUG-WHT-330ML-001'; // €14.95
const TSHIRT = 'TSH-BLK-M-001'; // €24.95
const NOW = new Date('2026-12-23T10:00:00.000Z');

/** A valid body of POST /orders; `items` and `guest` can be replaced per test. */
const orderBody = (overrides: Record<string, unknown> = {}) => ({
  items: [{ sku: MUG, quantity: 1 }],
  delivery_address: { street: 'Edisonweg 4', postal_code: '4382 NW', city: 'Vlissingen', country: 'NL' },
  payment_method: 'IDEAL',
  guest: { email: 'sam@example.com', full_name: 'Sam de Vries' },
  ...overrides,
});

describe('OrderService', () => {
  let prisma: PrismaClient;
  let service: OrderService;

  beforeAll(async () => {
    createTestDatabase('test-order-service');
    prisma = (await import('../../src/lib/prisma.js')).prisma;
    const { OrderService } = await import('../../src/services/OrderService.js');
    service = new OrderService(prisma, () => NOW);
  });

  // Every test starts without orders and with enough stock, so test order does not matter
  beforeEach(async () => {
    await prisma.orderItem.deleteMany();
    await prisma.order.deleteMany();
    await prisma.customer.deleteMany();
    await prisma.product.updateMany({ data: { cachedStockLevel: 100 } });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  describe('placeOrder saves the personalisation of every item (US-WS-05 AC4)', () => {
    it('saves a text, a photo, a logo and a blank item each with its own personalisation columns', async () => {
      const order = await service.placeOrder(
        orderBody({
          items: [
            { sku: MUG, quantity: 2, personalisation: { type: 'TEXT', text: 'Happy birthday' } },
            { sku: TSHIRT, quantity: 1, personalisation: { type: 'PHOTO', asset_url: '/uploads/photo.png' } },
            { sku: TSHIRT, quantity: 3, personalisation: { type: 'LOGO', asset_url: '/uploads/logo.png' } },
            { sku: MUG, quantity: 1 },
          ],
        }),
      );

      const rows = await prisma.orderItem.findMany({ where: { orderId: order.order_id } });
      const row = (id: string) => rows.find((item) => item.orderItemId === id)!;
      const [text, photo, logo, blank] = order.items.map((item) => row(item.order_item_id));

      expect(rows).toHaveLength(4);
      expect(text).toMatchObject({ sku: MUG, quantity: 2, personalisationType: 'TEXT', personalisationText: 'Happy birthday', personalisationAssetUrl: null });
      expect(photo).toMatchObject({ personalisationType: 'PHOTO', personalisationText: null, personalisationAssetUrl: '/uploads/photo.png' });
      expect(logo).toMatchObject({ quantity: 3, personalisationType: 'LOGO', personalisationAssetUrl: '/uploads/logo.png' });
      expect(blank).toMatchObject({ personalisationType: null, personalisationText: null, personalisationAssetUrl: null });
    });

    it('only saves the field that belongs to the type of personalisation', async () => {
      const order = await service.placeOrder(
        orderBody({ items: [{ sku: MUG, quantity: 1, personalisation: { type: 'TEXT', text: 'Hi', asset_url: '/uploads/x.png' } }] }),
      );

      const row = await prisma.orderItem.findFirstOrThrow({ where: { orderId: order.order_id } });
      expect(row.personalisationAssetUrl).toBeNull();
    });

    it('returns the items in the order of the request, as OrderLines with their personalisation', async () => {
      const order = await service.placeOrder(
        orderBody({
          items: [
            { sku: TSHIRT, quantity: 1, personalisation: { type: 'LOGO', asset_url: '/uploads/logo.png' } },
            { sku: MUG, quantity: 2 },
          ],
        }),
      );

      expect(order.items).toEqual([
        { order_item_id: expect.any(String), sku: TSHIRT, quantity: 1, personalisation: { type: 'LOGO', asset_url: '/uploads/logo.png' } },
        { order_item_id: expect.any(String), sku: MUG, quantity: 2 },
      ]);
    });
  });

  describe('placeOrder saves the order', () => {
    it('returns the Order resource with the total of the catalogue prices', async () => {
      const order = await service.placeOrder(
        orderBody({ items: [{ sku: MUG, quantity: 2 }, { sku: TSHIRT, quantity: 1 }] }),
      );

      expect(order).toEqual({
        order_id: expect.any(String),
        order_number: 'G4U-2026-000001',
        status: 'ORDER_RECEIVED',
        is_priority: false,
        payment_status: 'PAID',
        total: 54.85,
        promised_delivery_date: '2026-12-29T10:00:00.000Z',
        delivery_warning: null,
        delivery_address: { street: 'Edisonweg 4', postal_code: '4382 NW', city: 'Vlissingen', country: 'NL' },
        items: expect.any(Array),
      });
    });

    it('saves the price of the moment, so a later price change does not change the order', async () => {
      const order = await service.placeOrder(orderBody());
      await prisma.product.update({ where: { sku: MUG }, data: { unitPrice: 99 } });

      const row = await prisma.orderItem.findFirstOrThrow({ where: { orderId: order.order_id } });
      expect(row.unitPrice.toNumber()).toBe(14.95);
      await prisma.product.update({ where: { sku: MUG }, data: { unitPrice: 14.95 } });
    });

    it('saves the guest as a B2C customer and uses that customer again for the next order', async () => {
      const first = await service.placeOrder(orderBody());
      const second = await service.placeOrder(orderBody({ guest: { email: 'SAM@example.com', full_name: 'Sam de Vries' } }));

      const customers = await prisma.customer.findMany();
      expect(customers).toHaveLength(1);
      expect(customers[0]).toMatchObject({ email: 'sam@example.com', fullName: 'Sam de Vries', customerType: 'B2C', passwordHash: null });
      expect(first.order_number).toBe('G4U-2026-000001');
      expect(second.order_number).toBe('G4U-2026-000002');
    });

    it('promises delivery in 14 days with a warning when an item needs more than the stock', async () => {
      await prisma.product.update({ where: { sku: MUG }, data: { cachedStockLevel: 2 } });

      const order = await service.placeOrder(orderBody({ items: [{ sku: MUG, quantity: 2 }, { sku: MUG, quantity: 1 }] }));

      expect(order.promised_delivery_date).toBe('2027-01-06T10:00:00.000Z');
      expect(order.delivery_warning).toBe("Can't be delivered within 6 days. Expected in about 14 days.");
    });
  });

  describe('placeOrder refuses an invalid order and saves nothing', () => {
    const refused = async (body: unknown, message: RegExp) => {
      await expect(service.placeOrder(body)).rejects.toThrow(ValidationError);
      await expect(service.placeOrder(body)).rejects.toThrow(message);
      expect(await prisma.order.count()).toBe(0);
      expect(await prisma.orderItem.count()).toBe(0);
    };

    it('refuses a TEXT personalisation without text', () =>
      refused(orderBody({ items: [{ sku: MUG, quantity: 1, personalisation: { type: 'TEXT', text: ' ' } }] }), /items\.0\.personalisation\.text/));

    it.each(['PHOTO', 'LOGO'])('refuses a %s personalisation without asset_url', (type) =>
      refused(orderBody({ items: [{ sku: MUG, quantity: 1, personalisation: { type } }] }), /items\.0\.personalisation\.asset_url/));

    it('refuses an unknown type of personalisation', () =>
      refused(orderBody({ items: [{ sku: MUG, quantity: 1, personalisation: { type: 'VIDEO', asset_url: '/x' } }] }), /items\.0\.personalisation\.type/));

    it('refuses an unknown SKU', () => refused(orderBody({ items: [{ sku: 'MUG-001', quantity: 1 }] }), /Unknown SKU: MUG-001/));

    it('refuses a quantity below 1', () => refused(orderBody({ items: [{ sku: MUG, quantity: 0 }] }), /items\.0\.quantity/));

    it('refuses an order without items', () => refused(orderBody({ items: [] }), /items/));

    it('refuses an incomplete delivery address', () =>
      refused(orderBody({ delivery_address: { street: 'Edisonweg 4', city: 'Vlissingen', country: 'NL' } }), /delivery_address\.postal_code/));

    it('refuses an order without a guest', () => refused(orderBody({ guest: undefined }), /guest/));

    it('does not save the guest when the order is refused', async () => {
      await refused(orderBody({ items: [{ sku: MUG, quantity: 1 }, { sku: 'NOPE-001', quantity: 1 }] }), /Unknown SKU/);
      expect(await prisma.customer.count()).toBe(0);
    });
  });
});

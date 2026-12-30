/**
 * Business logic for placing orders (US-WS-05 AC4, US-WS-11).
 *
 * @module services/OrderService
 */
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import { DELIVERY_DAYS_IN_STOCK, DELIVERY_DAYS_OUT_OF_STOCK } from '../lib/delivery.js';
import { ValidationError } from '../lib/errors.js';
import { parsePlaceOrderRequest, type PersonalisationInput } from '../lib/orderRequest.js';
import type { OrderReceivedData } from '../messaging/schemas.js';
import { RoutingKey } from '../messaging/topology.js';
import type { Address, Order, OrderLine } from '../types/index.js';

/** The transaction client Prisma passes to `$transaction`. */
type Transaction = Prisma.TransactionClient;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The `personalisation_*` columns of `ORDER_ITEM` for one item: only the field that belongs to its type. */
function personalisationColumns(personalisation: PersonalisationInput | null | undefined) {
  if (!personalisation) return {};
  return personalisation.type === 'TEXT'
    ? { personalisationType: personalisation.type, personalisationText: personalisation.text }
    : { personalisationType: personalisation.type, personalisationAssetUrl: personalisation.asset_url };
}

/** The next order number of this year, for example `G4U-2026-000123`. */
async function nextOrderNumber(tx: Transaction, year: number): Promise<string> {
  const prefix = `G4U-${year}-`;
  const last = await tx.order.findFirst({
    where: { orderNumber: { startsWith: prefix } },
    orderBy: { orderNumber: 'desc' },
    select: { orderNumber: true },
  });
  const next = last ? Number(last.orderNumber.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(next).padStart(6, '0')}`;
}

/**
 * Places orders in the webshop database.
 *
 * Saves the customer, the order, its items with their personalisation and the `order.received` message in one
 * transaction, so an order is never saved half or without its message. The outbox relay sends the message.
 * Payment (US-WS-10) follows later: until then every order is `PAID`.
 */
export class OrderService {
  /**
   * @param db - Prisma client of the webshop database.
   * @param now - The current time, replaceable in tests.
   */
  constructor(
    private readonly db: PrismaClient,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /**
   * Places an order from the body of `POST /orders`.
   *
   * @param body - The request body, checked against {@link parsePlaceOrderRequest}.
   * @returns The saved order as the Order resource of the API specification.
   * @throws {ValidationError} When the body is not valid or contains a SKU that is not in the catalogue.
   */
  async placeOrder(body: unknown): Promise<Order> {
    const request = parsePlaceOrderRequest(body);
    const createdAt = this.now();

    return this.db.$transaction(async (tx) => {
      const skus = [...new Set(request.items.map((item) => item.sku))];
      const products = new Map(
        (await tx.product.findMany({ where: { sku: { in: skus } } })).map((product) => [product.sku, product]),
      );
      const unknown = skus.filter((sku) => !products.has(sku));
      if (unknown.length > 0) throw new ValidationError(`Unknown SKU: ${unknown.join(', ')}.`);

      // An item waits for a restock when the order needs more than the cached stock of its SKU (WS-FR005)
      const ordered = new Map<string, number>();
      for (const item of request.items) ordered.set(item.sku, (ordered.get(item.sku) ?? 0) + item.quantity);
      const delayed = [...ordered].some(([sku, quantity]) => quantity > products.get(sku)!.cachedStockLevel);
      const deliveryDays = delayed ? DELIVERY_DAYS_OUT_OF_STOCK : DELIVERY_DAYS_IN_STOCK;

      const { email, full_name: fullName } = request.guest;
      const customer = await tx.customer.upsert({
        where: { email },
        update: {},
        create: { email, fullName, customerType: 'B2C' },
      });

      const address = request.delivery_address;
      const order = await tx.order.create({
        data: {
          orderNumber: await nextOrderNumber(tx, createdAt.getUTCFullYear()),
          customerId: customer.customerId,
          paymentMethod: request.payment_method,
          paymentStatus: 'PAID',
          deliveryStreet: address.street,
          deliveryPostalCode: address.postal_code,
          deliveryCity: address.city,
          deliveryCountry: address.country,
          estimatedDeliveryDate: new Date(createdAt.getTime() + deliveryDays * DAY_MS),
          createdAt,
        },
      });

      // One by one, so the items keep the order of the request
      const items = [];
      for (const item of request.items) {
        items.push(
          await tx.orderItem.create({
            data: {
              orderId: order.orderId,
              sku: item.sku,
              quantity: item.quantity,
              unitPrice: products.get(item.sku)!.unitPrice,
              ...personalisationColumns(item.personalisation),
            },
          }),
        );
      }

      const total = items.reduce((sum, item) => sum.add(item.unitPrice.mul(item.quantity)), new Prisma.Decimal(0));

      const isPriority = customer.customerType === 'B2B';
      const deliveryAddress: Address = {
        street: order.deliveryStreet,
        postal_code: order.deliveryPostalCode,
        city: order.deliveryCity,
        country: order.deliveryCountry,
      };
      const lines = items.map((item): OrderLine => {
        const line: OrderLine = { order_item_id: item.orderItemId, sku: item.sku, quantity: item.quantity };
        if (item.personalisationType) {
          line.personalisation = {
            type: item.personalisationType,
            ...(item.personalisationText !== null && { text: item.personalisationText }),
            ...(item.personalisationAssetUrl !== null && { asset_url: item.personalisationAssetUrl }),
          };
        }
        return line;
      });

      const message: OrderReceivedData = {
        order_id: order.orderId,
        order_number: order.orderNumber,
        customer_id: customer.customerId,
        customer_type: customer.customerType,
        ...(customer.companyName !== null && { company_name: customer.companyName }),
        is_priority: isPriority,
        items: lines,
        delivery_address: deliveryAddress,
        promised_delivery_date: order.estimatedDeliveryDate.toISOString(),
        placed_at: order.createdAt.toISOString(),
      };
      await tx.outboxEvent.create({
        data: {
          eventType: RoutingKey.ORDER_RECEIVED,
          correlationId: order.orderId,
          payload: message as unknown as Prisma.InputJsonObject,
          createdAt,
        },
      });

      return {
        order_id: order.orderId,
        order_number: order.orderNumber,
        status: order.status,
        is_priority: isPriority,
        payment_status: order.paymentStatus,
        total: total.toNumber(),
        promised_delivery_date: order.estimatedDeliveryDate.toISOString(),
        delivery_warning: delayed
          ? `Can't be delivered within ${DELIVERY_DAYS_IN_STOCK} days. Expected in about ${DELIVERY_DAYS_OUT_OF_STOCK} days.`
          : null,
        delivery_address: deliveryAddress,
        items: lines,
      };
    });
  }
}

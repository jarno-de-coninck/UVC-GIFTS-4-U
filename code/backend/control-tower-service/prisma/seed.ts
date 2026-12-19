/**
 * Adds open test orders to the Control Tower database, to see if the overview stays fast (US-CT-15 AC1).
 *
 * Every order is made by sending its events through {@link handleEvent}, as the partners do, so the data is always valid.
 * The database in `DATABASE_URL` gets the orders on top of what it already has.
 *
 * Run it with `npm run prisma:seed`, or with another number of orders: `npm run prisma:seed -- 50`.
 *
 * @module prisma/seed
 */
// Must be the first import: lib/prisma.ts reads DATABASE_URL when it is loaded
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleEvent } from '../src/handleEvent.js';
import { prisma } from '../src/lib/prisma.js';
import type { EventEnvelope } from '../src/events.js';

/** How many orders the script makes, unless another number is given. */
const DEFAULT_ORDERS = 1000;

const DAY_IN_MS = 24 * 60 * 60 * 1000;

/** Some of the SKUs of products/api-message-design.md, at least one of every product. */
const SKUS = [
  'TSH-WHT-M-001',
  'TSH-BLK-XL-001',
  'MUG-WHT-330ML-001',
  'MUG-BLK-330ML-001',
  'PHC-CLR-SGS24-001',
  'CSH-GRY-50X50-001',
  'DUV-WHT-200X220-001',
  'STF-BRN-S-001',
];

/** The parts of an event that differ per event of an order. */
type SeedEvent = Pick<EventEnvelope, 'event_type' | 'producer' | 'data'>;

/** The happy flow after order.received. */
const HAPPY_FLOW: SeedEvent[] = [
  { event_type: 'stock.reserved', producer: 'WAREHOUSE', data: {} },
  { event_type: 'print.requested', producer: 'WAREHOUSE', data: {} },
  { event_type: 'print.started', producer: 'PRINTZ', data: {} },
  { event_type: 'print.ready_to_ship', producer: 'PRINTZ', data: {} },
  { event_type: 'shipment.in_transit', producer: 'DHL', data: { leg: 'PRINTZ_TO_CUSTOMER' } },
  { event_type: 'shipment.delivered', producer: 'DHL', data: { leg: 'PRINTZ_TO_CUSTOMER' } },
];

/**
 * An issue that can happen after `stepsDone` steps of the happy flow, e.g. out of stock on a new order.
 *
 * @param stepsDone - How many steps of {@link HAPPY_FLOW} the order has had, from 0 to 5.
 * @param sku - The SKU that is short when the order is out of stock.
 * @param revisedDate - The new date of a delay.
 */
function issueAfter(stepsDone: number, sku: string, revisedDate: string): SeedEvent {
  const issues: SeedEvent[] = [
    { event_type: 'stock.out_of_stock', producer: 'WAREHOUSE', data: { sku, exception: { exception_type: 'OUT_OF_STOCK', problem_dimension: 'QUANTITY', reason: 'No stock left' } } },
    { event_type: 'shipment.delayed', producer: 'DHL', data: { leg: 'WAREHOUSE_TO_PRINTZ', exception: { exception_type: 'VEHICLE_SHORTAGE', problem_dimension: 'TIME', reason: 'Too few vans', revised_date: revisedDate } } },
    { event_type: 'print.delayed', producer: 'PRINTZ', data: { exception: { exception_type: 'MACHINE_BREAKDOWN', problem_dimension: 'TIME', reason: 'Printer is being repaired', revised_date: revisedDate } } },
    { event_type: 'print.failed', producer: 'PRINTZ', data: { exception: { exception_type: 'PRINT_FAILED', problem_dimension: 'QUALITY', reason: 'Colours are wrong' } } },
    { event_type: 'shipment.delayed', producer: 'DHL', data: { leg: 'PRINTZ_TO_CUSTOMER', exception: { exception_type: 'STAFF_UNAVAILABLE', problem_dimension: 'TIME', reason: 'Too few drivers', revised_date: revisedDate } } },
    { event_type: 'shipment.failed', producer: 'DHL', data: { leg: 'PRINTZ_TO_CUSTOMER', exception: { exception_type: 'FAILED_DELIVERY', problem_dimension: 'TIME', reason: 'Nobody was home' } } },
  ];
  return issues[stepsDone];
}

/**
 * Adds `count` open orders, placed over the last 5 days.
 * One in 5 is a B2B priority order and one in 3 has two products. The orders are spread over every open status,
 * and one in 13 is delivered but open again, because the customer asked for a return.
 * About one in 9 has an issue, but never a B2B order: that would send emails (US-CT-26).
 *
 * @param count - How many orders to add.
 */
export async function seedOrders(count: number): Promise<void> {
  const now = Date.now();
  for (let i = 0; i < count; i++) {
    const orderId = randomUUID();
    const isB2B = i % 5 === 0;
    const isReturned = i % 13 === 0;
    const stepsDone = isReturned ? HAPPY_FLOW.length : i % HAPPY_FLOW.length;
    const placedAt = now - (5 * DAY_IN_MS * (count - i)) / count;
    // The standard delivery time of 6 days (FR016), and a day later for a delay
    const promisedDate = new Date(placedAt + 6 * DAY_IN_MS).toISOString();
    const revisedDate = new Date(placedAt + 7 * DAY_IN_MS).toISOString();
    const skus = [SKUS[i % SKUS.length], ...(i % 3 === 0 ? [SKUS[(i + 1) % SKUS.length]] : [])];

    const events: SeedEvent[] = [
      {
        event_type: 'order.received',
        producer: 'WEBSHOP',
        data: {
          // A part of the id, so a second run never makes the same order number again
          order_number: `G4U-2026-${orderId.slice(0, 8).toUpperCase()}`,
          customer_type: isB2B ? 'B2B' : 'B2C',
          is_priority: isB2B,
          items: skus.map((sku) => ({ order_item_id: randomUUID(), sku, quantity: isB2B ? 50 : 1 })),
          promised_delivery_date: promisedDate,
          placed_at: new Date(placedAt).toISOString(),
        },
      },
      ...HAPPY_FLOW.slice(0, stepsDone),
    ];
    if (isReturned) events.push({ event_type: 'return.requested', producer: 'WEBSHOP', data: { return_id: randomUUID(), reason: 'WRONG_PRINT' } });
    else if (!isB2B && i % 7 === 0) events.push(issueAfter(stepsDone, skus[0], revisedDate));

    for (const [index, event] of events.entries()) {
      await handleEvent({
        ...event,
        event_id: randomUUID(),
        event_version: 1,
        // Spread evenly from the moment the order was placed until now
        occurred_at: new Date(placedAt + ((now - placedAt) * index) / events.length).toISOString(),
        correlation_id: orderId,
        data: { order_id: orderId, ...event.data },
      });
    }
  }
}

/** Seeds the number of orders given on the command line, and disconnects. */
async function main(): Promise<void> {
  const count = Number(process.argv[2] ?? DEFAULT_ORDERS);
  if (!Number.isInteger(count) || count < 1) throw new Error('The number of orders must be a positive whole number.');
  try {
    console.log(`Adding ${count} open orders...`);
    await seedOrders(count);
    console.log(`Added ${count} open orders.`);
  } finally {
    await prisma.$disconnect();
  }
}

// Only seed when run as a script, not when a test imports this file
const isDirectRun = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (isDirectRun) {
  main().catch((error) => {
    console.error('Control Tower seed failed:', error);
    process.exit(1);
  });
}

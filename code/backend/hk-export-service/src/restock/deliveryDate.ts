/**
 * Delivery date rules for restock orders: the expected date and the date after a delay.
 *
 * @module restock/deliveryDate
 */

/** Standard lead time from Hong Kong to the warehouse (HK-FR002). */
export const DELIVERY_DAYS = 14;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * The date HK promises to deliver a restock order: the order date + 14 days.
 *
 * Adds whole days in milliseconds, so the result is exactly 14 × 24 hours
 * later in UTC, also across month and year boundaries.
 *
 * @param orderDate - When HK received the restock order.
 */
export function expectedDeliveryDate(orderDate: Date): Date {
  return new Date(orderDate.getTime() + DELIVERY_DAYS * MS_PER_DAY);
}

/**
 * The new delivery date after a dispatch delay (US-HK-07 AC1): the current
 * expected delivery date + `delayDays` whole days, in UTC like
 * {@link expectedDeliveryDate}.
 *
 * @param expected - The current expected delivery date of the order.
 * @param delayDays - How many days the dispatch is delayed.
 */
export function revisedDeliveryDate(expected: Date, delayDays: number): Date {
  return new Date(expected.getTime() + delayDays * MS_PER_DAY);
}

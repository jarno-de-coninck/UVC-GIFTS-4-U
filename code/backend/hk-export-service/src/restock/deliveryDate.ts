/**
 * Delivery date rules for restock orders.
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

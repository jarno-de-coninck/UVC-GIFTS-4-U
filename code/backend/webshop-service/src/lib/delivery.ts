/**
 * Delivery times of the webshop (WS-FR005, WS-FR009): the standard delivery time, and the longer one for a
 * product that has to be restocked first.
 *
 * @module lib/delivery
 */

/** Days until delivery when the product is in stock. */
export const DELIVERY_DAYS_IN_STOCK = 6;

/** Days until delivery when the product has to be restocked first. */
export const DELIVERY_DAYS_OUT_OF_STOCK = 14;

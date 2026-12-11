/**
 * The expected delivery date of a shipment, from its pickup date and leg.
 *
 * @module shipments/deliveryDate
 */
import type { TransportLeg } from '../generated/prisma/client.js';

/** How long DHL takes per leg: calendar days or working days (Monday to Friday). */
export type TransitTime = { days: number; unit: 'calendar' | 'working' };

/**
 * Transit time per leg, agreed with the product owner:
 * - Hong Kong to the warehouse takes 2 weeks, the same as HK-FR002.
 * - The warehouse and PRINTZ are both in Middelburg, so that leg is delivered the same day.
 * - The whole customer order is promised within 5 working days (CT-FR028), so DHL's
 *   part, to the customer and back for a return, is 1 working day within the Netherlands.
 */
export const TRANSIT_TIME: Record<TransportLeg, TransitTime> = {
  SUPPLIER_TO_WAREHOUSE: { days: 14, unit: 'calendar' },
  WAREHOUSE_TO_PRINTZ: { days: 0, unit: 'calendar' },
  PRINTZ_TO_CUSTOMER: { days: 1, unit: 'working' },
  CUSTOMER_TO_WAREHOUSE: { days: 1, unit: 'working' },
};

const SATURDAY = 6;
const SUNDAY = 0;

/** A copy of `date`, `days` days later in UTC; the time of day stays the same. */
function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

/**
 * When DHL expects to deliver a shipment: the pickup date plus the transit
 * time of its leg (see {@link TRANSIT_TIME}).
 *
 * Working days skip Saturday and Sunday, so a parcel picked up on Friday is
 * expected on Monday. Days are counted in UTC, like the timestamps in the
 * messages.
 *
 * @param leg - The leg of the shipment.
 * @param pickupDate - `requested_pickup_date` from the transport request.
 */
export function expectedDeliveryDate(leg: TransportLeg, pickupDate: Date): Date {
  const { days, unit } = TRANSIT_TIME[leg];
  if (unit === 'calendar') return addDays(pickupDate, days);

  let date = new Date(pickupDate);
  let remaining = days;
  while (remaining > 0) {
    date = addDays(date, 1);
    const weekday = date.getUTCDay();
    if (weekday !== SATURDAY && weekday !== SUNDAY) remaining--;
  }
  return date;
}

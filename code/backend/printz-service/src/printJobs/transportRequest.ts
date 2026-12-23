/**
 * The DHL transport request PRINTZ sends when a print job is ready to ship
 * (US-PZ-03).
 *
 * @module printJobs/transportRequest
 */
import { randomUUID } from 'node:crypto';
import type { Prisma, PrintJob } from '../generated/prisma/client.js';
import type { PrintJobWithItems } from './printJobResource.js';
import { parcelFor, type Parcel } from './skuDimensions.js';

/**
 * Where DHL picks up the products: PRINTZ in Middelburg. The same address the
 * warehouse sends the blanks to (`PRINTZ_ADDRESS` in the warehouse service).
 */
export const PRINTZ_ADDRESS = { street: 'Drukkerijweg 8', postal_code: '4332 AA', city: 'Middelburg', country: 'NL' } as const;

/**
 * The `data` of the `transport.requested` command for a print job that is
 * ready to ship: from PRINTZ to the customer, for the order of the job.
 *
 * DHL may pick it up right away, so the pickup date is the moment it was
 * packed. A priority order (B2B) asks for a priority transport (AC3).
 *
 * @param job - The print job that is ready to ship; its `ship_to` is the destination.
 * @param parcel - The parcel the products are shipped in.
 * @param readyAt - When the job was packed.
 */
export function transportRequestedData(job: PrintJob, parcel: Parcel, readyAt: Date) {
  return {
    // A new id per request: DHL never makes two shipments for the same request_id
    request_id: randomUUID(),
    leg: 'PRINTZ_TO_CUSTOMER',
    reference_type: 'ORDER',
    reference_id: job.orderId,
    origin: PRINTZ_ADDRESS,
    destination: {
      street: job.shipToStreet,
      postal_code: job.shipToPostalCode,
      city: job.shipToCity,
      country: job.shipToCountry,
    },
    parcel,
    is_priority: job.isPriority,
    requested_pickup_date: readyAt.toISOString(),
  } as const;
}

/**
 * The parcel DHL has to bring to the customer now that `job` is ready to ship,
 * or null when the order still waits for other print jobs (US-PZ-03 AC2).
 *
 * The print jobs of an order are shipped together, in one parcel, once the
 * last one is ready. A reprint is shipped on its own: it is made after the
 * order was already shipped, so it neither waits for nor counts the original jobs.
 *
 * Call it inside the transaction that made `job` ready to ship: it then sees
 * its new status, and two jobs of one order that become ready at the same
 * moment can not both miss each other.
 *
 * @param tx - The transaction that saved the new status of `job`.
 * @param job - The print job that just became `READY_TO_SHIP`.
 * @throws When a SKU is not in the fixed list, see {@link parcelFor}.
 */
export async function parcelToShip(tx: Prisma.TransactionClient, job: PrintJobWithItems): Promise<Parcel | null> {
  if (job.isReprint) return parcelFor(job.items);

  const jobsOfOrder = await tx.printJob.findMany({
    where: { orderId: job.orderId, isReprint: false },
    include: { items: true },
  });
  if (jobsOfOrder.some((other) => other.status !== 'READY_TO_SHIP')) return null;
  return parcelFor(jobsOfOrder.flatMap((other) => other.items));
}

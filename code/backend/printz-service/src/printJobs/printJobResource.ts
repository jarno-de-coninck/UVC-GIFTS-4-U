/**
 * The PrintJob resource of the PRINTZ API (products/api-specification.md).
 *
 * @module printJobs/printJobResource
 */
import type { PrintJob, PrintJobItem } from '../generated/prisma/client.js';

/** A print job as the database returns it, with its order lines. */
export type PrintJobWithItems = PrintJob & { items: PrintJobItem[] };

/**
 * Turns a database row into the PrintJob the API returns: the `PRINT_JOB`
 * columns in `snake_case`, the `ship_to_*` columns as one `ship_to` address
 * and each order line with its `personalisation_*` columns as one
 * `personalisation` object, the same shapes as in `print.requested`. A
 * personalisation only has the field that belongs to its type: `text` for
 * `TEXT`, `asset_url` for `PHOTO` and `LOGO`. Dates are ISO 8601 strings in UTC.
 *
 * @param job - The print job with its `items`.
 */
export function toPrintJobResource(job: PrintJobWithItems) {
  return {
    print_job_id: job.printJobId,
    order_id: job.orderId,
    order_number: job.orderNumber,
    is_priority: job.isPriority,
    is_reprint: job.isReprint,
    action_id: job.actionId,
    status: job.status,
    ship_to: {
      street: job.shipToStreet,
      postal_code: job.shipToPostalCode,
      city: job.shipToCity,
      country: job.shipToCountry,
    },
    scheduled_date: job.scheduledDate?.toISOString() ?? null,
    expected_ready_date: job.expectedReadyDate.toISOString(),
    created_at: job.createdAt.toISOString(),
    completed_at: job.completedAt?.toISOString() ?? null,
    items: job.items.map((item) => ({
      order_item_id: item.orderItemId,
      sku: item.sku,
      quantity: item.quantity,
      personalisation: {
        type: item.personalisationType,
        ...(item.personalisationText !== null && { text: item.personalisationText }),
        ...(item.personalisationAssetUrl !== null && { asset_url: item.personalisationAssetUrl }),
      },
    })),
  };
}

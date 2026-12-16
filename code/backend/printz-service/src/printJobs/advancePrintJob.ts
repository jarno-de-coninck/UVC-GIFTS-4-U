/**
 * Moves a print job to its next status (US-PZ-02).
 *
 * @module printJobs/advancePrintJob
 */
import { randomUUID } from 'node:crypto';
import type { PrintJobStatus, PrismaClient } from '../generated/prisma/client.js';
import { RoutingKey } from '../messaging/topology.js';
import type { PrintJobWithItems } from './printJobResource.js';
import { parcelFor } from './skuDimensions.js';

/** What happened to an advance, so the caller can answer each case differently. */
export type AdvanceResult =
  | { outcome: 'NOT_FOUND' }
  /** The job is in a status that cannot be advanced (yet); `status` is that status. */
  | { outcome: 'CANNOT_ADVANCE'; status: PrintJobStatus }
  | { outcome: 'ADVANCED'; job: PrintJobWithItems };

/** One step of a print job: its next status, what else changes and the event that tells the other services. */
type Step = {
  status: PrintJobStatus;
  /** Only set when printing is finished */
  completedAt?: Date;
  eventType: typeof RoutingKey.PRINT_STARTED | typeof RoutingKey.PRINT_COMPLETED | typeof RoutingKey.PRINT_READY_TO_SHIP;
  /** The fields of the event's `data` next to `print_job_id`, `order_id` and `is_reprint` */
  data: Record<string, unknown>;
};

/**
 * The next step of a print job, or null when it cannot be advanced (yet).
 *
 * - `QUEUED` → `PRINTING` with `print.started` and the expected ready date (US-PZ-02 AC1)
 * - `PRINTING` → `PRINTED` with `print.completed` and the number of printed products:
 *   the quantities of all its items together, as one job can print a mug ×2 and a T-shirt ×1 (US-PZ-02 AC2)
 * - `PRINTED` → `READY_TO_SHIP` with `print.ready_to_ship`, the moment it was packed and
 *   the parcel the job is shipped in (US-PZ-02 AC3)
 */
function nextStep(job: PrintJobWithItems, now: Date): Step | null {
  switch (job.status) {
    case 'QUEUED':
      return {
        status: 'PRINTING',
        eventType: RoutingKey.PRINT_STARTED,
        data: { expected_ready_date: job.expectedReadyDate.toISOString() },
      };
    case 'PRINTING':
      return {
        status: 'PRINTED',
        completedAt: now,
        eventType: RoutingKey.PRINT_COMPLETED,
        data: { quantity_printed: job.items.reduce((total, item) => total + item.quantity, 0) },
      };
    case 'PRINTED':
      return {
        status: 'READY_TO_SHIP',
        eventType: RoutingKey.PRINT_READY_TO_SHIP,
        data: { parcel: parcelFor(job.items), ready_at: now.toISOString() },
      };
    default:
      return null;
  }
}

/**
 * Moves a print job to its next status and writes the event of that step to
 * the outbox: `QUEUED` → `PRINTING` with `print.started` (US-PZ-02 AC1) and
 * `PRINTING` → `PRINTED` with `print.completed`, which also sets `completed_at` (AC2), and
 * `PRINTED` → `READY_TO_SHIP` with `print.ready_to_ship` and the parcel (AC3).
 *
 * Both are written in one transaction, so there is never a status change
 * without its event or the other way around (US-PZ-13 AC1). The outbox relay
 * publishes the event later. The event has the `order_id` as
 * `correlation_id`, so the Control Tower can link it to the order.
 *
 * A job that is waiting for its blanks or already ready to ship cannot be
 * advanced: then nothing is written. The `transport.requested` to DHL that
 * belongs with `print.ready_to_ship` follows in US-PZ-03.
 *
 * @param db - Prisma client of the PRINTZ database.
 * @param printJobId - The print job to advance.
 * @returns `ADVANCED` with the job and its items, `NOT_FOUND` or `CANNOT_ADVANCE`.
 */
export async function advancePrintJob(db: PrismaClient, printJobId: string): Promise<AdvanceResult> {
  const job = await db.printJob.findUnique({ where: { printJobId }, include: { items: true } });
  if (!job) return { outcome: 'NOT_FOUND' };

  const now = new Date();
  const step = nextStep(job, now);
  if (!step) return { outcome: 'CANNOT_ADVANCE', status: job.status };

  const event = {
    event_id: randomUUID(),
    event_type: step.eventType,
    event_version: 1,
    occurred_at: now.toISOString(),
    producer: 'PRINTZ',
    correlation_id: job.orderId,
    data: { print_job_id: job.printJobId, order_id: job.orderId, is_reprint: job.isReprint, ...step.data },
  };

  const [updated] = await db.$transaction([
    db.printJob.update({
      where: { printJobId },
      data: { status: step.status, ...(step.completedAt && { completedAt: step.completedAt }) },
      include: { items: true },
    }),
    db.outboxEvent.create({
      data: {
        eventId: event.event_id,
        eventType: event.event_type,
        correlationId: event.correlation_id,
        payload: JSON.stringify(event),
        createdAt: now,
      },
    }),
  ]);

  console.log(`Print job ${printJobId} is now ${step.status} (order ${job.orderNumber})`);
  return { outcome: 'ADVANCED', job: updated };
}

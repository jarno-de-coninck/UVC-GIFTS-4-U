/**
 * Moves a print job to its next status (US-PZ-02).
 *
 * @module printJobs/advancePrintJob
 */
import { randomUUID } from 'node:crypto';
import { Prisma } from '../generated/prisma/client.js';
import type { PrintJobStatus, PrismaClient } from '../generated/prisma/client.js';
import { RoutingKey } from '../messaging/topology.js';
import type { PrintJobWithItems } from './printJobResource.js';
import { parcelFor } from './skuDimensions.js';
import { nextStatus, type AdvancedStatus } from './printJobStatus.js';

/** What happened to an advance, so the caller can answer each case differently. */
export type AdvanceResult =
  | { outcome: 'NOT_FOUND' }
  /** The job is in a status that cannot be advanced (yet); `status` is that status. */
  | { outcome: 'CANNOT_ADVANCE'; status: PrintJobStatus }
  | { outcome: 'ADVANCED'; job: PrintJobWithItems };

/** What a step changes next to the status, and the event that tells the other services. */
type StepEvent = {
  /** Only set when printing is finished */
  completedAt?: Date;
  eventType: typeof RoutingKey.PRINT_STARTED | typeof RoutingKey.PRINT_COMPLETED | typeof RoutingKey.PRINT_READY_TO_SHIP;
  /** The fields of the event's `data` next to `print_job_id`, `order_id` and `is_reprint` */
  data: Record<string, unknown>;
};

/**
 * The event of each step, by the status the job moves to; the order of the
 * statuses is in {@link nextStatus}.
 *
 * - `PRINTING` (from `QUEUED`): `print.started` with the expected ready date (US-PZ-02 AC1)
 * - `PRINTED` (from `PRINTING`): `print.completed` with the number of printed products:
 *   the quantities of all its items together, as one job can print a mug ×2 and a T-shirt ×1 (AC2)
 * - `READY_TO_SHIP` (from `PRINTED`): `print.ready_to_ship` with the moment it was packed and
 *   the parcel the job is shipped in (AC3)
 */
const STEP_EVENTS: Readonly<Record<AdvancedStatus, (job: PrintJobWithItems, now: Date) => StepEvent>> = {
  PRINTING: (job) => ({
    eventType: RoutingKey.PRINT_STARTED,
    data: { expected_ready_date: job.expectedReadyDate.toISOString() },
  }),
  PRINTED: (job, now) => ({
    completedAt: now,
    eventType: RoutingKey.PRINT_COMPLETED,
    data: { quantity_printed: job.items.reduce((total, item) => total + item.quantity, 0) },
  }),
  READY_TO_SHIP: (job, now) => ({
    eventType: RoutingKey.PRINT_READY_TO_SHIP,
    data: { parcel: parcelFor(job.items), ready_at: now.toISOString() },
  }),
};

/** True when the error is Prisma's "record to update not found" (P2025). */
const isRecordNotFound = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025';

/**
 * Moves a print job one step to its next status and writes the event of that
 * step to the outbox: `QUEUED` → `PRINTING` with `print.started` (US-PZ-02 AC1),
 * `PRINTING` → `PRINTED` with `print.completed`, which also sets `completed_at` (AC2), and
 * `PRINTED` → `READY_TO_SHIP` with `print.ready_to_ship` and the parcel (AC3).
 *
 * Both are written in one transaction, so there is never a status change
 * without its event or the other way around (US-PZ-13 AC1). The outbox relay
 * publishes the event later. The event has the `order_id` as
 * `correlation_id`, so the Control Tower can link it to the order.
 *
 * A step can never be skipped or done twice (AC4):
 * - A job that is waiting for its blanks or already ready to ship has no next
 *   status, so nothing is written.
 * - The update only saves when the job still has the status it was read with.
 *   When a second request moved it in between, as with a double click, this
 *   request fails and its event is rolled back.
 *
 * The `transport.requested` to DHL that belongs with `print.ready_to_ship`
 * follows in US-PZ-03.
 *
 * @param db - Prisma client of the PRINTZ database.
 * @param printJobId - The print job to advance.
 * @returns `ADVANCED` with the job and its items, `NOT_FOUND` or `CANNOT_ADVANCE`.
 */
export async function advancePrintJob(db: PrismaClient, printJobId: string): Promise<AdvanceResult> {
  const job = await db.printJob.findUnique({ where: { printJobId }, include: { items: true } });
  if (!job) return { outcome: 'NOT_FOUND' };

  const status = nextStatus(job.status);
  if (!status) return { outcome: 'CANNOT_ADVANCE', status: job.status };

  const now = new Date();
  const step = STEP_EVENTS[status](job, now);
  const event = {
    event_id: randomUUID(),
    event_type: step.eventType,
    event_version: 1,
    occurred_at: now.toISOString(),
    producer: 'PRINTZ',
    correlation_id: job.orderId,
    data: { print_job_id: job.printJobId, order_id: job.orderId, is_reprint: job.isReprint, ...step.data },
  };

  try {
    const [updated] = await db.$transaction([
      db.printJob.update({
        // The status it was read with: another request that moved the job in between makes this one fail
        where: { printJobId, status: job.status },
        data: { status, ...(step.completedAt && { completedAt: step.completedAt }) },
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

    console.log(`Print job ${printJobId} is now ${status} (order ${job.orderNumber})`);
    return { outcome: 'ADVANCED', job: updated };
  } catch (error) {
    if (!isRecordNotFound(error)) throw error;
    // The other request won: answer with the status it gave the job
    const current = await db.printJob.findUniqueOrThrow({ where: { printJobId } });
    return { outcome: 'CANNOT_ADVANCE', status: current.status };
  }
}

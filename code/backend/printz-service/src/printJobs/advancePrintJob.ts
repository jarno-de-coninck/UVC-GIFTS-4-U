/**
 * Moves a print job to its next status (US-PZ-02).
 *
 * @module printJobs/advancePrintJob
 */
import { randomUUID } from 'node:crypto';
import type { PrintJobStatus, PrismaClient } from '../generated/prisma/client.js';
import { RoutingKey } from '../messaging/topology.js';
import type { PrintJobWithItems } from './printJobResource.js';

/** What happened to an advance, so the caller can answer each case differently. */
export type AdvanceResult =
  | { outcome: 'NOT_FOUND' }
  /** The job is in a status that cannot be advanced (yet); `status` is that status. */
  | { outcome: 'CANNOT_ADVANCE'; status: PrintJobStatus }
  | { outcome: 'ADVANCED'; job: PrintJobWithItems };

/**
 * Starts printing a queued print job: sets its status to `PRINTING` and
 * writes a `print.started` event to the outbox (US-PZ-02 AC1).
 *
 * Both are written in one transaction, so there is never a printing job
 * without its event or the other way around (US-PZ-13 AC1). The outbox relay
 * publishes the event later. The event has the `order_id` as
 * `correlation_id`, so the Control Tower can link it to the order.
 *
 * Only a `QUEUED` job can be advanced for now; the next steps (`PRINTED`,
 * `READY_TO_SHIP`) follow. For any other status nothing is written.
 *
 * @param db - Prisma client of the PRINTZ database.
 * @param printJobId - The print job to advance.
 * @returns `ADVANCED` with the job and its items, `NOT_FOUND` or `CANNOT_ADVANCE`.
 */
export async function advancePrintJob(db: PrismaClient, printJobId: string): Promise<AdvanceResult> {
  const job = await db.printJob.findUnique({ where: { printJobId } });
  if (!job) return { outcome: 'NOT_FOUND' };
  if (job.status !== 'QUEUED') return { outcome: 'CANNOT_ADVANCE', status: job.status };

  const startedAt = new Date();
  const started = {
    event_id: randomUUID(),
    event_type: RoutingKey.PRINT_STARTED,
    event_version: 1,
    occurred_at: startedAt.toISOString(),
    producer: 'PRINTZ',
    correlation_id: job.orderId,
    data: {
      print_job_id: job.printJobId,
      order_id: job.orderId,
      is_reprint: job.isReprint,
      expected_ready_date: job.expectedReadyDate.toISOString(),
    },
  } as const;

  const [updated] = await db.$transaction([
    db.printJob.update({
      where: { printJobId },
      data: { status: 'PRINTING' },
      include: { items: true },
    }),
    db.outboxEvent.create({
      data: {
        eventId: started.event_id,
        eventType: started.event_type,
        correlationId: started.correlation_id,
        payload: JSON.stringify(started),
        createdAt: startedAt,
      },
    }),
  ]);

  console.log(`Print job ${printJobId} is now PRINTING (order ${job.orderNumber})`);
  return { outcome: 'ADVANCED', job: updated };
}

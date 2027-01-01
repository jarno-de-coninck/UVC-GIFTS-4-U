/**
 * The failed print scenario (US-PZ-10): one print job comes off the machine
 * wrong, so the Control Tower sees a quality problem on its order.
 *
 * @module scenarios/printFailed
 */
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { PrismaClient } from '../generated/prisma/client.js';
import type { PrintJobStatus } from '../generated/prisma/enums.js';
import { notifyPrintJobsChanged } from '../lib/live.js';
import { RoutingKey } from '../messaging/topology.js';
import type { ScenarioResult } from './machineBreakdown.js';

/** The body of `POST /print-jobs/{print_job_id}/scenarios/print-failed` (products/api-specification.md). */
export const PrintFailedRequest = z.object({
  /** What went wrong, e.g. "The photo is printed blurry". */
  reason: z.string().trim().min(1),
});

export type PrintFailedRequest = z.infer<typeof PrintFailedRequest>;

/** What happened, so the route can pick the response. */
export type PrintFailedResult =
  | { outcome: 'FAILED'; result: ScenarioResult }
  | { outcome: 'NOT_FOUND' }
  | { outcome: 'NOT_PRINTING'; status: PrintJobStatus };

/**
 * Simulates a failed print (US-PZ-10 AC1 + AC2).
 *
 * Only a job that is `PRINTING` can fail: a print that has not started yet
 * cannot come off the machine wrong, and a printed job is already done.
 * In one transaction the job:
 *
 * - becomes `FAILED`, so the queue shows it until it is printed again (AC3);
 * - gets a `PRINT_EXCEPTION` with the reason, `PRINT_FAILED` and dimension
 *   `QUALITY`, without a new date: the job is printed again instead;
 * - writes a `print.failed` to the outbox, so the Control Tower shows the
 *   problem on the order, with PRINTZ (the producer) as responsible partner (AC2).
 *
 * The status is read and changed in the same transaction, and SQLite runs
 * one transaction at a time, so when two requests fail the same job at once,
 * the second one sees `FAILED` and saves nothing.
 *
 * @param db - Prisma client of the PRINTZ database.
 * @param printJobId - The print job that failed.
 * @param request - Why it failed.
 * @param now - When it failed.
 * @returns `FAILED` with the order id, `NOT_FOUND`, or `NOT_PRINTING` with the job's status.
 */
export async function simulatePrintFailed(
  db: PrismaClient,
  printJobId: string,
  { reason }: PrintFailedRequest,
  now = new Date(),
): Promise<PrintFailedResult> {
  const result = await db.$transaction(async (tx): Promise<PrintFailedResult> => {
    const job = await tx.printJob.findUnique({ where: { printJobId } });
    if (!job) return { outcome: 'NOT_FOUND' };
    if (job.status !== 'PRINTING') return { outcome: 'NOT_PRINTING', status: job.status };

    await tx.printJob.update({ where: { printJobId }, data: { status: 'FAILED' } });

    const exception = { exception_type: 'PRINT_FAILED', problem_dimension: 'QUALITY', reason } as const;
    const failed = {
      event_id: randomUUID(),
      event_type: RoutingKey.PRINT_FAILED,
      event_version: 1,
      occurred_at: now.toISOString(),
      producer: 'PRINTZ',
      correlation_id: job.orderId,
      data: { print_job_id: job.printJobId, order_id: job.orderId, is_reprint: job.isReprint, exception },
    } as const;

    await tx.printException.create({
      data: {
        printJobId,
        exceptionType: exception.exception_type,
        problemDimension: exception.problem_dimension,
        reason,
        createdAt: now,
      },
    });
    await tx.outboxEvent.create({
      data: {
        eventId: failed.event_id,
        eventType: failed.event_type,
        correlationId: failed.correlation_id,
        payload: JSON.stringify(failed),
        createdAt: now,
      },
    });
    return { outcome: 'FAILED', result: { affected_order_ids: [job.orderId] } };
  });

  if (result.outcome === 'FAILED') {
    console.log(`Print job ${printJobId} failed (${reason}): print.failed written to the outbox`);
    notifyPrintJobsChanged();
  }
  return result;
}

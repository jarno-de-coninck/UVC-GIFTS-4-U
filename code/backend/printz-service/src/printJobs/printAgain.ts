/**
 * Printing a failed job again (US-PZ-10 AC3): after a failed print, the
 * employee puts the job back in the queue as a new attempt.
 *
 * @module printJobs/printAgain
 */
import type { PrintJobStatus, PrismaClient } from '../generated/prisma/client.js';
import { notifyPrintJobsChanged } from '../lib/live.js';
import type { PrintJobWithItems } from './printJobResource.js';

/** What happened, so the route can pick the response. */
export type PrintAgainResult =
  | { outcome: 'QUEUED'; job: PrintJobWithItems }
  | { outcome: 'NOT_FOUND' }
  | { outcome: 'NOT_FAILED'; status: PrintJobStatus };

/**
 * Puts a `FAILED` print job back in the queue: its status becomes `QUEUED`,
 * so the next advance starts printing it again with a new `print.started`.
 *
 * The job keeps its `created_at`, so it keeps its place in the queue: the
 * customer has waited since then, so the new attempt is not put at the back.
 * Its print exception stays, as the history of the failed attempt.
 *
 * No event is written: the message design has none for this step, and the
 * next `print.started` tells the other services the job is printed again.
 *
 * The status is read and changed in the same transaction, and SQLite runs
 * one transaction at a time, so when two requests come in at once, the
 * second one sees `QUEUED` and changes nothing.
 *
 * @param db - Prisma client of the PRINTZ database.
 * @param printJobId - The failed print job.
 * @returns `QUEUED` with the job and its items, `NOT_FOUND`, or `NOT_FAILED` with the job's status.
 */
export async function printAgain(db: PrismaClient, printJobId: string): Promise<PrintAgainResult> {
  const result = await db.$transaction(async (tx): Promise<PrintAgainResult> => {
    const job = await tx.printJob.findUnique({ where: { printJobId } });
    if (!job) return { outcome: 'NOT_FOUND' };
    if (job.status !== 'FAILED') return { outcome: 'NOT_FAILED', status: job.status };

    const queued = await tx.printJob.update({
      where: { printJobId },
      data: { status: 'QUEUED' },
      include: { items: true },
    });
    return { outcome: 'QUEUED', job: queued };
  });

  if (result.outcome === 'QUEUED') {
    console.log(`Print job ${printJobId} is back in the queue to be printed again (order ${result.job.orderNumber})`);
    notifyPrintJobsChanged();
  }
  return result;
}

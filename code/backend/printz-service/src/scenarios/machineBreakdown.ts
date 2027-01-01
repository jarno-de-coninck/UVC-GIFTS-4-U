/**
 * The machine breakdown scenario (US-PZ-09): the printer breaks down, so
 * every job it still has to print is ready later.
 *
 * @module scenarios/machineBreakdown
 */
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { PrismaClient } from '../generated/prisma/client.js';
import { RoutingKey } from '../messaging/topology.js';

const HOUR_MS = 60 * 60 * 1000;

/** The body of `POST /scenarios/machine-breakdown` (products/api-specification.md). */
export const MachineBreakdownRequest = z.object({
  /** What broke, e.g. "Print head of printer 2 broke down". */
  reason: z.string().trim().min(1),
  /** The expected repair time: every affected job is ready this many hours later. */
  delay_hours: z.int().min(1),
});

export type MachineBreakdownRequest = z.infer<typeof MachineBreakdownRequest>;

/** The ScenarioResult of the API specification: the orders that got an exception. */
export type ScenarioResult = { affected_order_ids: string[] };

/**
 * Simulates a machine breakdown (US-PZ-09 AC1 + AC2).
 *
 * Every job the machine still has to print, `QUEUED` or `PRINTING`, is
 * delayed by `delay_hours`. A job that waits for its blanks is not on the
 * machine yet, and a printed job is already done, so they keep their date.
 * For each affected job, in one transaction:
 *
 * - a `PRINT_EXCEPTION` with the reason, `MACHINE_BREAKDOWN`, dimension `TIME`
 *   and the new ready date;
 * - the new date as the job's expected ready date, so the queue and its next
 *   `print.started` show it;
 * - a `print.delayed` in the outbox with that date as `revised_date`, so the
 *   Control Tower knows the order is late (AC2).
 *
 * All or nothing: when one write fails, no job is delayed and no event is sent.
 *
 * @param db - Prisma client of the PRINTZ database.
 * @param request - The reason and the expected repair time in hours.
 * @param now - When the machine broke down.
 * @returns The ids of the affected orders, each once.
 */
export async function simulateMachineBreakdown(
  db: PrismaClient,
  { reason, delay_hours: delayHours }: MachineBreakdownRequest,
  now = new Date(),
): Promise<ScenarioResult> {
  const jobs = await db.$transaction(async (tx) => {
    // Saved even when no job is affected: the printer is down until the repair is confirmed (US-PZ-09 AC3)
    await tx.machineBreakdown.create({ data: { reason, delayHours, brokeDownAt: now } });

    const affected = await tx.printJob.findMany({
      where: { status: { in: ['QUEUED', 'PRINTING'] } },
      orderBy: { createdAt: 'asc' },
    });

    for (const job of affected) {
      const revisedReadyDate = new Date(job.expectedReadyDate.getTime() + delayHours * HOUR_MS);
      const exception = {
        exception_type: 'MACHINE_BREAKDOWN',
        problem_dimension: 'TIME',
        reason,
        revised_date: revisedReadyDate.toISOString(),
      } as const;
      const delayed = {
        event_id: randomUUID(),
        event_type: RoutingKey.PRINT_DELAYED,
        event_version: 1,
        occurred_at: now.toISOString(),
        producer: 'PRINTZ',
        correlation_id: job.orderId,
        data: { print_job_id: job.printJobId, order_id: job.orderId, is_reprint: job.isReprint, exception },
      } as const;

      await tx.printException.create({
        data: {
          printJobId: job.printJobId,
          exceptionType: exception.exception_type,
          problemDimension: exception.problem_dimension,
          reason,
          revisedReadyDate,
          createdAt: now,
        },
      });
      await tx.printJob.update({ where: { printJobId: job.printJobId }, data: { expectedReadyDate: revisedReadyDate } });
      await tx.outboxEvent.create({
        data: {
          eventId: delayed.event_id,
          eventType: delayed.event_type,
          correlationId: delayed.correlation_id,
          payload: JSON.stringify(delayed),
          createdAt: now,
        },
      });
    }
    return affected;
  });

  const affectedOrderIds = [...new Set(jobs.map((job) => job.orderId))];
  console.log(
    `Machine breakdown (${reason}): ${jobs.length} print job(s) of ${affectedOrderIds.length} order(s) delayed by ${delayHours} hour(s)`,
  );
  return { affected_order_ids: affectedOrderIds };
}

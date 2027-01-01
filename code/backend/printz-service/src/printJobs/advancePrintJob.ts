/**
 * Moves a print job to its next status (US-PZ-02) and, once it is ready to
 * ship, asks DHL to transport it (US-PZ-03).
 *
 * @module printJobs/advancePrintJob
 */
import { randomUUID } from 'node:crypto';
import { Prisma } from '../generated/prisma/client.js';
import type { PrintJobStatus, PrismaClient } from '../generated/prisma/client.js';
import { RoutingKey } from '../messaging/topology.js';
import type { PrintJobWithItems } from './printJobResource.js';
import { parcelFor } from './skuDimensions.js';
import { parcelToShip, transportRequestedData } from './transportRequest.js';
import { nextStatus, type AdvancedStatus } from './printJobStatus.js';
import { isMachineBrokenDown } from '../scenarios/machineRepair.js';

/** What happened to an advance, so the caller can answer each case differently. */
export type AdvanceResult =
  | { outcome: 'NOT_FOUND' }
  /** The job is in a status that cannot be advanced (yet); `status` is that status. */
  | { outcome: 'CANNOT_ADVANCE'; status: PrintJobStatus }
  /** The printer is broken down, so the job cannot start or finish printing until the repair is confirmed (US-PZ-09 AC3). */
  | { outcome: 'MACHINE_BROKEN_DOWN' }
  | { outcome: 'ADVANCED'; job: PrintJobWithItems };

/** One event a step writes to the outbox: its type and its whole `data`. */
type StepEvent = {
  eventType:
    | typeof RoutingKey.PRINT_STARTED
    | typeof RoutingKey.PRINT_COMPLETED
    | typeof RoutingKey.PRINT_READY_TO_SHIP
    | typeof RoutingKey.TRANSPORT_REQUESTED;
  data: Record<string, unknown>;
};

/** What a step changes next to the status, and the events that tell the other services. */
type Step = {
  /** Only set when printing is finished */
  completedAt?: Date;
  events: StepEvent[];
};

/** A print event: the fields every print event has (PrintJobBase) plus its own `fields`. */
const printEvent = (job: PrintJobWithItems, eventType: StepEvent['eventType'], fields: Record<string, unknown>): StepEvent => ({
  eventType,
  data: { print_job_id: job.printJobId, order_id: job.orderId, is_reprint: job.isReprint, ...fields },
});

/**
 * What each step writes, by the status the job moves to; the order of the
 * statuses is in {@link nextStatus}.
 *
 * - `PRINTING` (from `QUEUED`): `print.started` with the expected ready date (US-PZ-02 AC1)
 * - `PRINTED` (from `PRINTING`): `print.completed` with the number of printed products:
 *   the quantities of all its items together, as one job can print a mug ×2 and a T-shirt ×1 (AC2)
 * - `READY_TO_SHIP` (from `PRINTED`): `print.ready_to_ship` with the moment it was packed and
 *   the parcel of the job (AC3)
 */
const STEPS: Readonly<Record<AdvancedStatus, (job: PrintJobWithItems, now: Date) => Step>> = {
  PRINTING: (job) => ({
    events: [printEvent(job, RoutingKey.PRINT_STARTED, { expected_ready_date: job.expectedReadyDate.toISOString() })],
  }),
  PRINTED: (job, now) => ({
    completedAt: now,
    events: [
      printEvent(job, RoutingKey.PRINT_COMPLETED, {
        quantity_printed: job.items.reduce((total, item) => total + item.quantity, 0),
      }),
    ],
  }),
  // The transport.requested that may come with it is added in the transaction, see parcelToShip
  READY_TO_SHIP: (job, now) => ({
    events: [printEvent(job, RoutingKey.PRINT_READY_TO_SHIP, { parcel: parcelFor(job.items), ready_at: now.toISOString() })],
  }),
};

/** The steps that need the print machine: starting and finishing a print. Packing a printed job does not. */
const NEEDS_MACHINE: ReadonlySet<AdvancedStatus> = new Set(['PRINTING', 'PRINTED']);

/** True when the error is Prisma's "record to update not found" (P2025). */
const isRecordNotFound = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025';

/**
 * Moves a print job one step to its next status and writes the event of that
 * step to the outbox: `QUEUED` → `PRINTING` with `print.started` (US-PZ-02 AC1),
 * `PRINTING` → `PRINTED` with `print.completed`, which also sets `completed_at` (AC2), and
 * `PRINTED` → `READY_TO_SHIP` with `print.ready_to_ship` and the parcel (AC3). When that
 * was the last job of the order, a `transport.requested` asks DHL to bring the
 * order to the customer (US-PZ-03), see {@link parcelToShip}.
 *
 * The status and its events are written in one transaction, so there is never
 * a status change without its events or the other way around (US-PZ-13 AC1).
 * The outbox relay publishes them later. Every event has the `order_id` as
 * `correlation_id`, so the Control Tower can link it to the order.
 *
 * A step can never be skipped or done twice (AC4):
 * - A job that is waiting for its blanks or already ready to ship has no next
 *   status, so nothing is written.
 * - The update only saves when the job still has the status it was read with.
 *   When a second request moved it in between, as with a double click, this
 *   request fails and its event is rolled back.
 *
 * While the printer is broken down a job cannot start or finish printing
 * (US-PZ-09 AC3); a printed job can still be packed.
 *
 * @param db - Prisma client of the PRINTZ database.
 * @param printJobId - The print job to advance.
 * @returns `ADVANCED` with the job and its items, `NOT_FOUND`, `CANNOT_ADVANCE` or `MACHINE_BROKEN_DOWN`.
 */
export async function advancePrintJob(db: PrismaClient, printJobId: string): Promise<AdvanceResult> {
  const job = await db.printJob.findUnique({ where: { printJobId }, include: { items: true } });
  if (!job) return { outcome: 'NOT_FOUND' };

  const status = nextStatus(job.status);
  if (!status) return { outcome: 'CANNOT_ADVANCE', status: job.status };
  if (NEEDS_MACHINE.has(status) && (await isMachineBrokenDown(db))) return { outcome: 'MACHINE_BROKEN_DOWN' };

  const now = new Date();
  const step = STEPS[status](job, now);
  /** The whole message of one event of this step, with the envelope. */
  const toMessage = ({ eventType, data }: StepEvent) => ({
    event_id: randomUUID(),
    event_type: eventType,
    event_version: 1,
    occurred_at: now.toISOString(),
    producer: 'PRINTZ',
    correlation_id: job.orderId,
    data,
  });

  try {
    // Interactive, so parcelToShip reads the other jobs of the order in the same transaction
    const updated = await db.$transaction(async (tx) => {
      const saved = await tx.printJob.update({
        // The status it was read with: another request that moved the job in between makes this one fail
        where: { printJobId, status: job.status },
        data: { status, ...(step.completedAt && { completedAt: step.completedAt }) },
        include: { items: true },
      });

      const events = [...step.events];
      if (status === 'READY_TO_SHIP') {
        const parcel = await parcelToShip(tx, saved);
        if (parcel) events.push({ eventType: RoutingKey.TRANSPORT_REQUESTED, data: transportRequestedData(saved, parcel, now) });
      }

      for (const message of events.map(toMessage)) {
        await tx.outboxEvent.create({
          data: {
            eventId: message.event_id,
            eventType: message.event_type,
            correlationId: message.correlation_id,
            payload: JSON.stringify(message),
            createdAt: now,
          },
        });
      }
      return saved;
    });

    console.log(`Print job ${printJobId} is now ${status} (order ${job.orderNumber})`);
    return { outcome: 'ADVANCED', job: updated };
  } catch (error) {
    if (!isRecordNotFound(error)) throw error;
    // The other request won: answer with the status it gave the job
    const current = await db.printJob.findUniqueOrThrow({ where: { printJobId } });
    return { outcome: 'CANNOT_ADVANCE', status: current.status };
  }
}

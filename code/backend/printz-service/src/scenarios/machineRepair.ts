/**
 * The state of the print machine after a breakdown, and confirming its repair
 * (US-PZ-09 AC3).
 *
 * @module scenarios/machineRepair
 */
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';

const HOUR_MS = 60 * 60 * 1000;

/** The MachineState of the API: is the printer working, and if not, why and until when. */
export type MachineState =
  | { status: 'WORKING' }
  | { status: 'BROKEN_DOWN'; reason: string; broke_down_at: string; expected_repair_at: string };

/** What happened to a repair, so the route can answer each case differently. */
export type RepairResult = { outcome: 'NOT_BROKEN_DOWN' } | { outcome: 'REPAIRED'; machine: MachineState };

/** Both the Prisma client and a transaction client can read the machine. */
type Db = PrismaClient | Prisma.TransactionClient;

/** Breakdowns whose repair is not confirmed yet. */
const NOT_REPAIRED = { repairedAt: null } as const;

/**
 * True while a breakdown is not repaired, so no job can start or finish printing.
 *
 * @param db - Prisma client, or the transaction the check is part of.
 */
export async function isMachineBrokenDown(db: Db): Promise<boolean> {
  return (await db.machineBreakdown.count({ where: NOT_REPAIRED })) > 0;
}

/**
 * The state of the printer (`GET /machine`). With more than one open
 * breakdown it shows the latest, as that one has the latest expected repair.
 *
 * @param db - Prisma client of the PRINTZ database.
 */
export async function getMachineState(db: Db): Promise<MachineState> {
  const latest = await db.machineBreakdown.findFirst({ where: NOT_REPAIRED, orderBy: { brokeDownAt: 'desc' } });
  if (!latest) return { status: 'WORKING' };

  return {
    status: 'BROKEN_DOWN',
    reason: latest.reason,
    broke_down_at: latest.brokeDownAt.toISOString(),
    expected_repair_at: new Date(latest.brokeDownAt.getTime() + latest.delayHours * HOUR_MS).toISOString(),
  };
}

/**
 * Confirms the repair (US-PZ-09 AC3): every open breakdown gets `repaired_at`,
 * so jobs can start and finish printing again. The expected ready dates the
 * breakdown gave the jobs stay, so the queue keeps showing the new dates.
 *
 * No event is sent: the Control Tower already got a `print.delayed` with the
 * new date per job, and sees printing continue through `print.started` and
 * `print.completed`.
 *
 * @param db - Prisma client of the PRINTZ database.
 * @param now - When the repair was confirmed.
 * @returns `REPAIRED` with the new state, or `NOT_BROKEN_DOWN` when nothing was broken.
 */
export async function confirmMachineRepair(db: PrismaClient, now = new Date()): Promise<RepairResult> {
  const { count } = await db.machineBreakdown.updateMany({ where: NOT_REPAIRED, data: { repairedAt: now } });
  if (count === 0) return { outcome: 'NOT_BROKEN_DOWN' };

  console.log(`Machine repaired: printing continues`);
  return { outcome: 'REPAIRED', machine: { status: 'WORKING' } };
}

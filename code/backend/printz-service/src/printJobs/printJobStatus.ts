/**
 * The order of the statuses of a print job (US-PZ-02). The only place that
 * knows which status follows which, so a step can never be skipped.
 *
 * @module printJobs/printJobStatus
 */
import type { PrintJobStatus } from '../generated/prisma/client.js';

/** A status a print job gets through `advance`. */
export type AdvancedStatus = 'PRINTING' | 'PRINTED' | 'READY_TO_SHIP';

/**
 * The status after each status, one step at a time. `WAITING_FOR_BLANKS` has
 * none: the job is queued when its blanks arrive, not through `advance`.
 * `READY_TO_SHIP` has none: it is the last step at PRINTZ. `FAILED` has none:
 * it goes back to `QUEUED` through print-again (US-PZ-10 AC3), not through `advance`.
 */
const NEXT_STATUS: Readonly<Record<PrintJobStatus, AdvancedStatus | null>> = {
  WAITING_FOR_BLANKS: null,
  QUEUED: 'PRINTING',
  PRINTING: 'PRINTED',
  PRINTED: 'READY_TO_SHIP',
  READY_TO_SHIP: null,
  FAILED: null,
};

/**
 * The status a print job moves to when it is advanced (US-PZ-02 AC4).
 *
 * @param status - The current status of the job.
 * @returns The next status, or null when the job cannot be advanced.
 * @example nextStatus('QUEUED') // 'PRINTING'
 */
export function nextStatus(status: PrintJobStatus): AdvancedStatus | null {
  return NEXT_STATUS[status];
}

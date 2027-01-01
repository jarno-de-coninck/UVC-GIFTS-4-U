import { RefusedError } from '../errors.js';
import type { DailyCapacity, MachineState, PrintJob, ScenarioResult } from '../types.js';

/** Gateway prefix of printz-service (products/api-specification.md). */
export const DEFAULT_PRINTZ_API_BASE = '/api/printz';

/**
 * How many print jobs the queue page loads at once. The API pages its lists; a test queue stays
 * well below this, so the page shows the whole queue without paging.
 */
export const QUEUE_PAGE_SIZE = 100;

/**
 * Returns the configured PRINTZ API base URL (via the API gateway by default).
 *
 * Every call of this frontend goes to this base URL, so it only talks to the PRINTZ API (US-PZ-07 AC3).
 */
export function getPrintzApiBase(configuredBase?: string): string {
  const raw = configuredBase ?? import.meta.env.VITE_PRINTZ_API_URL ?? DEFAULT_PRINTZ_API_BASE;
  return raw.replace(/\/+$/, '');
}

/**
 * The print queue in queue order: B2B first, then by arrival (`GET /print-jobs`).
 *
 * @throws When the API answers with an error status or cannot be reached.
 */
export async function fetchPrintQueue(base = getPrintzApiBase()): Promise<PrintJob[]> {
  const res = await fetch(`${base}/print-jobs?page_size=${QUEUE_PAGE_SIZE}`);
  if (!res.ok) throw new Error(`Could not load the print queue (${res.status})`);
  return (await res.json()).data;
}

/**
 * Calls `onChange` every time a print job changed, through the Server-Sent Events of
 * `GET /print-jobs/stream`. EventSource reconnects by itself when the connection drops.
 *
 * @returns A function that closes the stream.
 */
export function subscribeToPrintJobs(onChange: () => void, base = getPrintzApiBase()): () => void {
  const stream = new EventSource(`${base}/print-jobs/stream`);
  stream.onmessage = onChange;
  return () => stream.close();
}

/**
 * Sends a POST and returns the response when it is ok.
 *
 * @throws {RefusedError} With the API's message when the job does not exist (404) or its status does not allow it (409).
 * @throws {Error} With `failure` and the status for every other error, such as an API that is down.
 */
async function post(url: string, failure: string, body?: unknown): Promise<Response> {
  const res = await fetch(url, {
    method: 'POST',
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  });
  if (res.ok) return res;
  if (res.status === 404 || res.status === 409) throw new RefusedError((await res.json()).error.message);
  throw new Error(`${failure} (${res.status})`);
}

/** Moves a print job to its next status, for example from "Queued" to "Printing" (`POST /print-jobs/{id}/advance`). */
export async function advancePrintJob(printJobId: string, base = getPrintzApiBase()): Promise<PrintJob> {
  const res = await post(`${base}/print-jobs/${printJobId}/advance`, 'Could not advance the print job');
  return res.json();
}

/**
 * Marks a printing job as failed with a reason (US-PZ-10 AC1, `POST /print-jobs/{id}/scenarios/print-failed`).
 * PRINTZ saves a print exception and publishes a 'print failed' event.
 */
export async function reportPrintFailed(printJobId: string, reason: string, base = getPrintzApiBase()): Promise<ScenarioResult> {
  const res = await post(`${base}/print-jobs/${printJobId}/scenarios/print-failed`, 'Could not save the failed print', { reason });
  return res.json();
}

/** Puts a failed job back in the queue as a new attempt (US-PZ-10 AC3, `POST /print-jobs/{id}/print-again`). */
export async function printAgain(printJobId: string, base = getPrintzApiBase()): Promise<PrintJob> {
  const res = await post(`${base}/print-jobs/${printJobId}/print-again`, 'Could not print the job again');
  return res.json();
}

/**
 * Simulates a machine breakdown (US-PZ-09 AC1, `POST /scenarios/machine-breakdown`): every queued and printing job is
 * delayed by the repair time, and the Control Tower gets a time problem for each of their orders.
 *
 * @param reason - Why the machine broke down, one of the time reasons.
 * @param delayHours - The expected repair time in whole hours, at least 1.
 * @returns The ids of the delayed orders.
 */
export async function simulateMachineBreakdown(
  reason: string,
  delayHours: number,
  base = getPrintzApiBase()
): Promise<ScenarioResult> {
  const res = await post(`${base}/scenarios/machine-breakdown`, 'Could not save the machine breakdown', {
    reason,
    delay_hours: delayHours
  });
  return res.json();
}

/**
 * Whether the printer works or is broken down (`GET /machine`). While it is broken down, no job can start or finish
 * printing until the repair is confirmed (US-PZ-09 AC3).
 *
 * @throws When the API answers with an error status or cannot be reached.
 */
export async function fetchMachineState(base = getPrintzApiBase()): Promise<MachineState> {
  const res = await fetch(`${base}/machine`);
  if (!res.ok) throw new Error(`Could not load the state of the printer (${res.status})`);
  return res.json();
}

/**
 * Confirms the repair after a machine breakdown, so printing continues (US-PZ-09 AC3, `POST /machine/repair`).
 * The jobs keep the new dates of the breakdown.
 *
 * @throws {RefusedError} When the printer is not broken down (409).
 */
export async function confirmMachineRepair(base = getPrintzApiBase()): Promise<MachineState> {
  const res = await post(`${base}/machine/repair`, 'Could not confirm the repair');
  return res.json();
}

/**
 * The daily print capacity from today on, day by day (US-PZ-06 AC1, `GET /capacity`). A day only shows once it has a
 * capacity: a day that gets its first print job starts with the default capacity.
 *
 * @throws When the API answers with an error status or cannot be reached.
 */
export async function fetchCapacity(base = getPrintzApiBase()): Promise<DailyCapacity[]> {
  const res = await fetch(`${base}/capacity`);
  if (!res.ok) throw new Error(`Could not load the daily capacity (${res.status})`);
  return (await res.json()).data;
}

/**
 * Sets how many print jobs fit on one day (US-PZ-06 AC1, `PUT /capacity/{capacity_date}`). Jobs already planned on that
 * day keep their day; only new jobs look at the new capacity.
 *
 * @param capacityDate - The day as `YYYY-MM-DD`.
 * @param maxJobsPerDay - A whole number, at least 0. With 0 no new job is planned on that day.
 * @throws When the API refuses the value or cannot be reached.
 */
export async function setCapacity(capacityDate: string, maxJobsPerDay: number, base = getPrintzApiBase()): Promise<DailyCapacity> {
  const res = await fetch(`${base}/capacity/${capacityDate}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ max_jobs_per_day: maxJobsPerDay })
  });
  if (!res.ok) throw new Error(`Could not save the daily capacity (${res.status})`);
  return res.json();
}

import type { PrintJob } from '../types.js';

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

import type { Shipment } from '../types.js';

/** Gateway prefix of dhl-service (products/api-specification.md). */
export const DEFAULT_DHL_API_BASE = '/api/dhl';

/**
 * Returns the configured DHL API base URL (via the API gateway by default).
 */
export function getDhlApiBase(configuredBase?: string): string {
  const raw = configuredBase ?? import.meta.env.VITE_DHL_API_URL ?? DEFAULT_DHL_API_BASE;
  return raw.replace(/\/+$/, '');
}

/** How many shipments the table shows: the newest ones. */
const PAGE_SIZE = 100;

/**
 * The newest shipments, newest first (`GET /shipments`).
 *
 * @throws When the API answers with an error status or cannot be reached.
 */
export async function fetchShipments(base = getDhlApiBase()): Promise<Shipment[]> {
  const res = await fetch(`${base}/shipments?page_size=${PAGE_SIZE}`);
  if (!res.ok) throw new Error(`Could not load the shipments (${res.status})`);
  return (await res.json()).data;
}

/**
 * Calls `onChange` every time a shipment changed, through the Server-Sent Events of
 * `GET /shipments/stream`. EventSource reconnects by itself when the connection drops.
 *
 * @returns A function that closes the stream.
 */
export function subscribeToShipments(onChange: () => void, base = getDhlApiBase()): () => void {
  const stream = new EventSource(`${base}/shipments/stream`);
  stream.onmessage = onChange;
  return () => stream.close();
}

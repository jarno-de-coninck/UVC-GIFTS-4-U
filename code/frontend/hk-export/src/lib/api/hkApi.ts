import type { RestockOrder } from '../types.js';

/** Gateway prefix of hk-export-service (products/api-specification.md). */
export const DEFAULT_HK_API_BASE = '/api/hk-export';

/**
 * Returns the configured HK Export API base URL (via the API gateway by default).
 */
export function getHkApiBase(configuredBase?: string): string {
  const raw = configuredBase ?? import.meta.env.VITE_HK_API_URL ?? DEFAULT_HK_API_BASE;
  return raw.replace(/\/+$/, '');
}

/**
 * The first page of restock orders, newest first (`GET /restock-orders`).
 *
 * @throws When the API answers with an error status or cannot be reached.
 */
export async function fetchRestockOrders(base = getHkApiBase()): Promise<RestockOrder[]> {
  const res = await fetch(`${base}/restock-orders`);
  if (!res.ok) throw new Error(`Could not load the restock orders (${res.status})`);
  return (await res.json()).data;
}

/**
 * Calls `onChange` every time a restock order changed, through the Server-Sent Events of
 * `GET /restock-orders/stream`. EventSource reconnects by itself when the connection drops.
 *
 * @returns A function that closes the stream.
 */
export function subscribeToRestockOrders(onChange: () => void, base = getHkApiBase()): () => void {
  const stream = new EventSource(`${base}/restock-orders/stream`);
  stream.onmessage = onChange;
  return () => stream.close();
}

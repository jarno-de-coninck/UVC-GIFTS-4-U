import { RefusedError } from '../errors.js';
import type { DelayRequest, RestockOrder } from '../types.js';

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
 * Dispatches a restock order (`POST /restock-orders/{restock_order_id}/dispatch`).
 *
 * @param quantity - How many items to send: the whole open quantity, or less for a partial delivery.
 * @returns The restock order with its new status.
 * @throws {RefusedError} With the API's own message when HK refuses, e.g. an order that does not exist (404) or is already fully dispatched (409).
 * @throws When the API answers with another error status, e.g. the gateway while HK is down (502), or cannot be reached.
 */
export async function dispatchRestockOrder(restockOrderId: string, quantity: number, base = getHkApiBase()): Promise<RestockOrder> {
  const res = await fetch(`${base}/restock-orders/${restockOrderId}/dispatch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ quantity_dispatched: quantity })
  });
  // Only HK's own refusals are written for people; other errors, such as the gateway's, are technical
  if ([404, 409, 422].includes(res.status)) throw new RefusedError((await res.json()).error.message);
  if (!res.ok) throw new Error(`Could not dispatch the restock order (${res.status})`);
  return res.json();
}

/**
 * Delays a restock order (`POST /restock-orders/{restock_order_id}/scenarios/delay`).
 *
 * @returns The restock order with its new expected delivery date.
 * @throws {RefusedError} With the API's own message when HK refuses: an order that does not exist (404) or is already fully dispatched (409).
 * @throws When the API answers with another error status, e.g. the gateway while HK is down (502), or cannot be reached.
 */
export async function delayRestockOrder(restockOrderId: string, delay: DelayRequest, base = getHkApiBase()): Promise<RestockOrder> {
  const res = await fetch(`${base}/restock-orders/${restockOrderId}/scenarios/delay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(delay)
  });
  // A 400 is left out on purpose: the form already refuses what the API would, and its message is technical
  if ([404, 409].includes(res.status)) throw new RefusedError((await res.json()).error.message);
  if (!res.ok) throw new Error(`Could not delay the restock order (${res.status})`);
  return res.json();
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

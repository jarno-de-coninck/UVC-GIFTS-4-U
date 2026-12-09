/** Calls to the Control Tower API, through the API gateway. */
import type { OrderEvent, StockItem, TrackedOrder } from './types';

const API_URL = `${import.meta.env.VITE_API_URL ?? 'http://localhost:3000'}/api/control-tower`;

/** All open orders for the overview. */
export async function fetchOrders(): Promise<TrackedOrder[]> {
  const res = await fetch(`${API_URL}/orders`);
  if (!res.ok) throw new Error(`Could not load the orders (${res.status})`);
  return (await res.json()).data;
}

/** One order for its detail page. */
export async function fetchOrder(orderId: string): Promise<TrackedOrder> {
  const res = await fetch(`${API_URL}/orders/${orderId}`);
  if (!res.ok) throw new Error(`Could not load the order (${res.status})`);
  return res.json();
}

/** The events of one order for its timeline, oldest first. */
export async function fetchOrderEvents(orderId: string): Promise<OrderEvent[]> {
  const res = await fetch(`${API_URL}/orders/${orderId}/events`);
  if (!res.ok) throw new Error(`Could not load the events of the order (${res.status})`);
  return (await res.json()).data;
}

/**
 * Calls `onChange` every time an order changed, through the Server-Sent Events of `GET /orders/stream`.
 * EventSource reconnects by itself when the connection drops.
 *
 * @returns A function that closes the stream.
 */
export function subscribeToOrders(onChange: () => void): () => void {
  const stream = new EventSource(`${API_URL}/orders/stream`);
  stream.onmessage = onChange;
  return () => stream.close();
}

/** The last known stock per SKU, for the stock card of the overview. */
export async function fetchStock(): Promise<StockItem[]> {
  const res = await fetch(`${API_URL}/stock`);
  if (!res.ok) throw new Error(`Could not load the stock (${res.status})`);
  return (await res.json()).data;
}

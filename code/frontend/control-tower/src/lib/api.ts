/** Calls to the Control Tower API, through the API gateway. */
import type { TrackedOrder } from './types';

const API_URL = `${import.meta.env.VITE_API_URL ?? 'http://localhost:3000'}/api/control-tower`;

/** All open orders for the overview. */
export async function fetchOrders(): Promise<TrackedOrder[]> {
  const res = await fetch(`${API_URL}/orders`);
  if (!res.ok) throw new Error(`Could not load the orders (${res.status})`);
  return (await res.json()).data;
}

import type { InventoryItem } from '../types/inventory.js';

export const DEFAULT_WAREHOUSE_API_BASE = '/api/warehouse';

/**
 * Returns the configured warehouse API base URL (via the API gateway by default).
 */
export function getWarehouseApiBase(configuredBase?: string): string {
  const raw = configuredBase ?? import.meta.env.VITE_WAREHOUSE_API_URL ?? DEFAULT_WAREHOUSE_API_BASE;
  return raw.replace(/\/+$/, '');
}

/**
 * Fetches all SKUs from the warehouse API.
 */
export async function fetchInventory(
  fetchFn: typeof fetch = fetch,
  baseUrl?: string
): Promise<InventoryItem[]> {
  const url = `${getWarehouseApiBase(baseUrl)}/inventory`;
  const response = await fetchFn(url, {
    headers: { Accept: 'application/json' }
  });

  if (!response.ok) {
    throw new Error(`Warehouse API returned ${response.status}`);
  }

  return (await response.json()) as InventoryItem[];
}

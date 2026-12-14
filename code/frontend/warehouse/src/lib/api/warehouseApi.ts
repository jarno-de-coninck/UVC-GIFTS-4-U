import type { InventoryItem } from '../types/inventory.js';

export const DEFAULT_WAREHOUSE_API_BASE = 'http://localhost:3000/api/warehouse';

interface InventoryListPayload {
  data: InventoryItem[];
}

export function getWarehouseApiBase(configuredBase?: string): string {
  const fromEnv =
    import.meta.env.VITE_WAREHOUSE_API_URL ??
    (import.meta.env.VITE_API_URL ? `${import.meta.env.VITE_API_URL.replace(/\/+$/, '')}/api/warehouse` : undefined);
  const raw = configuredBase ?? fromEnv ?? DEFAULT_WAREHOUSE_API_BASE;
  return raw.replace(/\/+$/, '');
}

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

  const body = (await response.json()) as InventoryListPayload | InventoryItem[];
  return Array.isArray(body) ? body : body.data;
}

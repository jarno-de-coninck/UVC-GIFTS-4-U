import type {
  InventoryItem,
  SeasonalThreshold,
  SeasonalThresholdInput,
  StockMovement
} from '../types/inventory.js';

export const DEFAULT_WAREHOUSE_API_BASE = 'http://localhost:3000/api/warehouse';

interface ListPayload<T> {
  data: T[];
}

export function getWarehouseApiBase(configuredBase?: string): string {
  const fromEnv =
    import.meta.env.VITE_WAREHOUSE_API_URL ??
    (import.meta.env.VITE_API_URL
      ? `${import.meta.env.VITE_API_URL.replace(/\/+$/, '')}/api/warehouse`
      : undefined);
  const raw = configuredBase ?? fromEnv ?? DEFAULT_WAREHOUSE_API_BASE;
  return raw.replace(/\/+$/, '');
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: { message?: string }; message?: string };
    return body.error?.message ?? body.message ?? `Warehouse API returned ${response.status}`;
  } catch {
    return `Warehouse API returned ${response.status}`;
  }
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

  const body = (await response.json()) as ListPayload<InventoryItem> | InventoryItem[];
  return Array.isArray(body) ? body : body.data;
}

export async function fetchStockMovements(
  sku: string,
  fetchFn: typeof fetch = fetch,
  baseUrl?: string
): Promise<StockMovement[]> {
  const url = `${getWarehouseApiBase(baseUrl)}/inventory/${encodeURIComponent(sku)}/movements`;
  const response = await fetchFn(url, {
    headers: { Accept: 'application/json' }
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response));
  }

  const body = (await response.json()) as ListPayload<StockMovement> | StockMovement[];
  return Array.isArray(body) ? body : body.data;
}

export async function fetchSeasonalThresholds(
  fetchFn: typeof fetch = fetch,
  baseUrl?: string
): Promise<SeasonalThreshold[]> {
  const url = `${getWarehouseApiBase(baseUrl)}/seasonal-thresholds`;
  const response = await fetchFn(url, {
    headers: { Accept: 'application/json' }
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response));
  }

  const body = (await response.json()) as ListPayload<SeasonalThreshold> | SeasonalThreshold[];
  return Array.isArray(body) ? body : body.data;
}

export async function createSeasonalThreshold(
  input: SeasonalThresholdInput,
  fetchFn: typeof fetch = fetch,
  baseUrl?: string
): Promise<SeasonalThreshold> {
  const url = `${getWarehouseApiBase(baseUrl)}/seasonal-thresholds`;
  const response = await fetchFn(url, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(input)
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response));
  }

  return (await response.json()) as SeasonalThreshold;
}

export async function deleteSeasonalThreshold(
  thresholdId: string,
  fetchFn: typeof fetch = fetch,
  baseUrl?: string
): Promise<void> {
  const url = `${getWarehouseApiBase(baseUrl)}/seasonal-thresholds/${encodeURIComponent(thresholdId)}`;
  const response = await fetchFn(url, {
    method: 'DELETE',
    headers: { Accept: 'application/json' }
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response));
  }
}

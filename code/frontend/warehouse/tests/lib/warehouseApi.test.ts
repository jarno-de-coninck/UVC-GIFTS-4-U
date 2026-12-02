import { describe, it, expect, vi } from 'vitest';
import { fetchInventory, getWarehouseApiBase } from '../../src/lib/api/warehouseApi.js';

describe('warehouseApi', () => {
  it('defaults to the warehouse API gateway path', () => {
    expect(getWarehouseApiBase()).toBe('/api/warehouse');
  });

  it('fetches inventory only from the warehouse API endpoint', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        { sku: 'TSH-001', name: 'T-Shirt', quantity: 50, reserved: 5, reorderPoint: 20 }
      ]
    });

    const items = await fetchInventory(mockFetch as unknown as typeof fetch, '/api/warehouse/');

    expect(mockFetch).toHaveBeenCalledWith('/api/warehouse/inventory', {
      headers: { Accept: 'application/json' }
    });
    expect(items).toHaveLength(1);
    expect(items[0].sku).toBe('TSH-001');
  });

  it('throws when the warehouse API responds with an error status', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: false, status: 503 });

    await expect(fetchInventory(mockFetch as unknown as typeof fetch)).rejects.toThrow(
      'Warehouse API returned 503'
    );
  });
});

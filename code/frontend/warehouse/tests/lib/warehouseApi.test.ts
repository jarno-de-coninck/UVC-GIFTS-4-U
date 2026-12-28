import { describe, it, expect, vi } from 'vitest';
import { fetchInventory, getWarehouseApiBase } from '../../src/lib/api/warehouseApi.js';

describe('warehouseApi', () => {
  it('defaults to the warehouse API gateway URL', () => {
    expect(getWarehouseApiBase()).toBe('http://localhost:3000/api/warehouse');
  });

  it('fetches paginated inventory from the warehouse API endpoint', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [
          {
            sku: 'TSH-WHT-M-001',
            product_name: 'T-Shirt',
            quantity_on_hand: 50,
            quantity_reserved: 5,
            quantity_available: 45,
            reorder_point: 20,
            is_below_reorder_point: false
          }
        ],
        page: 1,
        page_size: 25,
        total: 1
      })
    });

    const items = await fetchInventory(mockFetch as unknown as typeof fetch, '/api/warehouse/');

    expect(mockFetch).toHaveBeenCalledWith('/api/warehouse/inventory', {
      headers: { Accept: 'application/json' }
    });
    expect(items).toHaveLength(1);
    expect(items[0].sku).toBe('TSH-WHT-M-001');
  });

  it('throws when the warehouse API responds with an error status', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: false, status: 503 });

    await expect(fetchInventory(mockFetch as unknown as typeof fetch)).rejects.toThrow(
      'Warehouse API returned 503'
    );
  });
});

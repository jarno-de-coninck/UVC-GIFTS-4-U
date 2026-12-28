import { render, screen, waitFor } from '@testing-library/svelte';
import { describe, it, expect, vi, afterEach } from 'vitest';
import Page from '../../src/routes/+page.svelte';

describe('stock page', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('loads stock items from the warehouse API and highlights low stock', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [
          {
            sku: 'TSH-WHT-M-001',
            product_name: 'White T-Shirt',
            quantity_on_hand: 100,
            quantity_reserved: 10,
            quantity_available: 90,
            reorder_point: 30,
            is_below_reorder_point: false
          },
          {
            sku: 'MUG-WHT-330ML-001',
            product_name: 'Ceramic Mug',
            quantity_on_hand: 15,
            quantity_reserved: 5,
            quantity_available: 10,
            reorder_point: 25,
            is_below_reorder_point: true
          }
        ],
        page: 1,
        page_size: 25,
        total: 2
      })
    } as Response);

    render(Page);

    expect(screen.getByRole('heading', { name: 'Stock' })).toBeInTheDocument();
    expect(await screen.findByText('TSH-WHT-M-001')).toBeInTheDocument();
    expect(screen.getByText('MUG-WHT-330ML-001')).toBeInTheDocument();
    expect(screen.getByText('Low stock', { selector: '.badge' })).toBeInTheDocument();
  });

  it('updates stock automatically without reloading when data changes', async () => {
    vi.useFakeTimers();

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: [
            {
              sku: 'MUG-WHT-330ML-001',
              product_name: 'Ceramic Mug',
              quantity_on_hand: 50,
              quantity_reserved: 0,
              quantity_available: 50,
              reorder_point: 25,
              is_below_reorder_point: false
            }
          ]
        })
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: [
            {
              sku: 'MUG-WHT-330ML-001',
              product_name: 'Ceramic Mug',
              quantity_on_hand: 12,
              quantity_reserved: 0,
              quantity_available: 12,
              reorder_point: 25,
              is_below_reorder_point: true
            }
          ]
        })
      } as Response);

    render(Page);

    await waitFor(() => {
      expect(screen.getByText('In stock', { selector: '.badge' })).toBeInTheDocument();
    });

    await vi.advanceTimersByTimeAsync(5000);

    await waitFor(() => {
      expect(screen.getByText('Low stock', { selector: '.badge' })).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('shows an error alert when the API request fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: false,
      status: 502
    } as Response);

    render(Page);

    expect(await screen.findByRole('alert')).toHaveTextContent('502');
  });
});

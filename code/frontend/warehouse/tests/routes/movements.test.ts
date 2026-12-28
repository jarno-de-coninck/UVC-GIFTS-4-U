import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi, afterEach } from 'vitest';
import MovementsPage from '../../src/routes/movements/+page.svelte';

describe('movements page', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads movements for the first SKU and reloads when another SKU is selected', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: [
            {
              sku: 'MUG-WHT-330ML-001',
              product_name: 'White Mug 330ml',
              quantity_on_hand: 110,
              quantity_reserved: 0,
              quantity_available: 110,
              reorder_point: 50,
              is_below_reorder_point: false
            },
            {
              sku: 'TSH-WHT-M-001',
              product_name: 'White T-Shirt M',
              quantity_on_hand: 80,
              quantity_reserved: 0,
              quantity_available: 80,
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
              movement_id: 'mov-1',
              sku: 'MUG-WHT-330ML-001',
              movement_type: 'RESTOCK_RECEIPT',
              quantity_delta: 50,
              reference_id: 'restock-1',
              reason: 'Restock delivery (restock-1)',
              created_at: '2026-12-18T10:00:00.000Z'
            }
          ]
        })
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: [
            {
              movement_id: 'mov-2',
              sku: 'TSH-WHT-M-001',
              movement_type: 'ORDER_RESERVATION',
              quantity_delta: -4,
              reference_id: 'order-1',
              reason: 'Shipped to PRINTZ (order-1)',
              created_at: '2026-12-18T11:00:00.000Z'
            }
          ]
        })
      } as Response);

    render(MovementsPage);

    expect(await screen.findByText('RESTOCK_RECEIPT')).toBeInTheDocument();
    expect(screen.getByText('+50')).toBeInTheDocument();

    const select = screen.getByLabelText('SKU');
    await fireEvent.change(select, { target: { value: 'TSH-WHT-M-001' } });

    expect(await screen.findByText('ORDER_RESERVATION')).toBeInTheDocument();
    expect(screen.getByText('-4')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

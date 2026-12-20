import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, it, expect, vi, afterEach } from 'vitest';
import SeasonalThresholdsPage from '../../src/routes/seasonal-thresholds/+page.svelte';

describe('seasonal thresholds page', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('lists thresholds, creates a new one, and deletes an existing one', async () => {
    vi.spyOn(globalThis, 'fetch')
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
            }
          ]
        })
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: [
            {
              threshold_id: 'th-1',
              sku: 'MUG-WHT-330ML-001',
              label: 'Sinterklaas peak',
              min_stock_level: 90,
              batch_size: 180,
              start_date: '2026-11-15',
              end_date: '2026-12-05'
            }
          ]
        })
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          threshold_id: 'th-2',
          sku: 'MUG-WHT-330ML-001',
          label: 'Christmas peak',
          min_stock_level: 120,
          batch_size: 200,
          start_date: '2026-12-10',
          end_date: '2026-12-26'
        })
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 204
      } as Response);

    render(SeasonalThresholdsPage);

    expect(await screen.findByText('Sinterklaas peak')).toBeInTheDocument();

    await fireEvent.input(screen.getByLabelText('Label'), { target: { value: 'Christmas peak' } });
    await fireEvent.input(screen.getByLabelText('Min stock level'), { target: { value: '120' } });
    await fireEvent.input(screen.getByLabelText('Batch size'), { target: { value: '200' } });
    await fireEvent.input(screen.getByLabelText('Start date'), { target: { value: '2026-12-10' } });
    await fireEvent.input(screen.getByLabelText('End date'), { target: { value: '2026-12-26' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Save threshold' }));

    expect(await screen.findByText('Christmas peak')).toBeInTheDocument();

    const deleteButtons = screen.getAllByRole('button', { name: 'Delete' });
    await fireEvent.click(deleteButtons[0]);

    await waitFor(() => {
      expect(screen.queryByText('Sinterklaas peak')).not.toBeInTheDocument();
    });
  });
});

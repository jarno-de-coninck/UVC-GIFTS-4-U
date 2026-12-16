/**
 * Component test for the Insights page.
 *
 * `fetchTrends`, `fetchStock`, `fetchKpis` and `subscribeToOrders` are mocked, so the test doesn't need the API gateway.
 *
 * @module tests/routes/insights/insightsPage
 */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi, onTestFinished } from 'vitest';
import { tick } from 'svelte';
import Page from '../../../src/routes/insights/+page.svelte';
import { fetchKpis, fetchStock, fetchTrends } from '../../../src/lib/api.js';
import { defaultPeriod } from '../../../src/lib/period.js';

/** The live stream of the mocked API: the test sends an update or checks that the page closed it. */
const live = vi.hoisted(() => ({ sendUpdate: () => {}, close: vi.fn() }));

vi.mock('../../../src/lib/api.js', () => ({
  fetchTrends: vi.fn().mockResolvedValue([]),
  fetchStock: vi.fn().mockResolvedValue([]),
  fetchKpis: vi.fn().mockResolvedValue([]),
  subscribeToOrders: vi.fn((onChange: () => void) => {
    live.sendUpdate = onChange;
    return live.close;
  })
}));

/** Picks a start date as a browser does: `input` updates the bound value, `change` follows when the pick is done. */
const chooseFrom = async (value: string) => {
  const from = screen.getByLabelText('From');
  await fireEvent.input(from, { target: { value } });
  await fireEvent.change(from);
};

/** The orders of the week of 23 November. */
const week = (orderCount: number) => [{ week_start_date: '2026-11-23', order_count: orderCount }];

/** Tests for the Insights page. */
describe('insights page', () => {
  it('shows the Insights heading', () => {
    render(Page);

    expect(screen.getByRole('heading', { name: 'Insights' })).toBeInTheDocument();
  });

  it('US-CT-34 AC1: shows the orders per week it loaded from the API', async () => {
    vi.mocked(fetchTrends).mockResolvedValueOnce(week(5));

    render(Page);

    expect(screen.getByText('Orders per week')).toBeInTheDocument();
    expect(await screen.findByLabelText('Week of 23 Nov 2026: 5')).toBeInTheDocument();
  });

  it('US-CT-34 AC1: counts a new order after a live update, without a reload', async () => {
    vi.mocked(fetchTrends).mockResolvedValueOnce(week(5)).mockResolvedValueOnce(week(6));
    render(Page);
    await screen.findByLabelText('Week of 23 Nov 2026: 5');

    live.sendUpdate();

    expect(await screen.findByLabelText('Week of 23 Nov 2026: 6')).toBeInTheDocument();
  });

  it('keeps the chart it showed when a reload fails', async () => {
    vi.mocked(fetchTrends).mockResolvedValueOnce(week(5)).mockRejectedValueOnce(new Error('Could not load the trends (500)'));
    render(Page);
    await screen.findByLabelText('Week of 23 Nov 2026: 5');

    live.sendUpdate();
    await new Promise((resolve) => setTimeout(resolve));

    expect(screen.getByLabelText('Week of 23 Nov 2026: 5')).toBeInTheDocument();
  });

  it('US-CT-35 AC1: shows the KPIs it loaded from the API, and updates them live', async () => {
    vi.mocked(fetchKpis)
      .mockResolvedValueOnce([{ name: 'ON_TIME_PERCENTAGE', value: 91.7, status: 'WARNING' }])
      .mockResolvedValueOnce([{ name: 'ON_TIME_PERCENTAGE', value: 95, status: 'OK' }]);
    render(Page);
    expect(await screen.findByText('91.7%')).toBeInTheDocument();

    // A delivery comes in
    live.sendUpdate();

    expect(await screen.findByText('95%')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'On-time delivery' })).toHaveTextContent('On target');
  });

  it('US-CT-35 AC1: says which period the KPIs are about', () => {
    render(Page);

    expect(screen.getByLabelText('From')).toHaveValue(defaultPeriod().from);
    expect(screen.getByLabelText('To')).toHaveValue(defaultPeriod().to);
  });

  it('US-CT-34 AC3: loads the trends and the KPIs of the period the employee chooses', async () => {
    render(Page);

    await chooseFrom('2026-11-02');

    const chosen = { from: '2026-11-02', to: defaultPeriod().to };
    expect(fetchTrends).toHaveBeenLastCalledWith(chosen, '');
    expect(fetchKpis).toHaveBeenLastCalledWith(chosen);
  });

  it('US-CT-34 AC3: keeps what it shows when a typed start date is after the end date', async () => {
    render(Page);
    await tick();
    vi.mocked(fetchTrends).mockClear();

    await chooseFrom('2099-01-01');

    expect(fetchTrends).not.toHaveBeenCalled();
  });

  it('US-CT-34 AC3: loads the trends and the KPIs of the last 12 weeks until another period is chosen', () => {
    render(Page);

    expect(fetchTrends).toHaveBeenLastCalledWith(defaultPeriod(), '');
    expect(fetchKpis).toHaveBeenLastCalledWith(defaultPeriod());
  });

  it('keeps the KPIs it showed when a reload fails', async () => {
    vi.mocked(fetchKpis)
      .mockResolvedValueOnce([{ name: 'ON_TIME_PERCENTAGE', value: 91.7, status: 'WARNING' }])
      .mockRejectedValueOnce(new Error('Could not load the KPIs (500)'));
    render(Page);
    await screen.findByText('91.7%');

    live.sendUpdate();
    await new Promise((resolve) => setTimeout(resolve));

    expect(screen.getByText('91.7%')).toBeInTheDocument();
  });

  it('US-CT-34 AC2: shows the stock level per week of the SKU the employee chooses', async () => {
    // Every load asks for both, so the mocks stay until the test ends; then back to the empty defaults
    onTestFinished(() => {
      vi.mocked(fetchStock).mockResolvedValue([]);
      vi.mocked(fetchTrends).mockResolvedValue([]);
    });
    vi.mocked(fetchStock).mockResolvedValue([
      { sku: 'MUG-WHT-330ML-001', product_name: 'Mug', current_stock: 40, reorder_point: 100, is_stock_risk: true }
    ]);
    vi.mocked(fetchTrends).mockImplementation(async (_period, sku) => [
      { week_start_date: '2026-11-23', order_count: 5, ...(sku && { stock_level: 40 }) }
    ]);
    render(Page);
    // No stock chart until an SKU is chosen
    await screen.findByRole('option', { name: 'Mug (MUG-WHT-330ML-001)' });
    expect(screen.queryByText(/^Stock of/)).not.toBeInTheDocument();

    await fireEvent.change(screen.getByLabelText('SKU'), { target: { value: 'MUG-WHT-330ML-001' } });

    expect(fetchTrends).toHaveBeenLastCalledWith(defaultPeriod(), 'MUG-WHT-330ML-001');
    expect(await screen.findByText('Stock of MUG-WHT-330ML-001 per week')).toBeInTheDocument();
    expect(screen.getByLabelText('Week of 23 Nov 2026: 40')).toBeInTheDocument();
  });

  it('US-CT-34 AC2: never shows the stock of the previous SKU under the name of a new one whose load failed', async () => {
    onTestFinished(() => {
      vi.mocked(fetchStock).mockResolvedValue([]);
      vi.mocked(fetchTrends).mockResolvedValue([]);
    });
    vi.mocked(fetchStock).mockResolvedValue([
      { sku: 'MUG-WHT-330ML-001', product_name: 'Mug', current_stock: 40, reorder_point: 100, is_stock_risk: true },
      { sku: 'TSH-WHT-M-001', product_name: 'T-shirt', current_stock: 80, reorder_point: 50, is_stock_risk: false }
    ]);
    vi.mocked(fetchTrends).mockImplementation(async (_period, sku) => {
      if (sku === 'TSH-WHT-M-001') throw new Error('Could not load the trends (500)');
      return [{ week_start_date: '2026-11-23', order_count: 5, ...(sku && { stock_level: 40 }) }];
    });
    render(Page);
    await screen.findByRole('option', { name: 'T-shirt (TSH-WHT-M-001)' });
    await fireEvent.change(screen.getByLabelText('SKU'), { target: { value: 'MUG-WHT-330ML-001' } });
    await screen.findByText('Stock of MUG-WHT-330ML-001 per week');

    await fireEvent.change(screen.getByLabelText('SKU'), { target: { value: 'TSH-WHT-M-001' } });
    await new Promise((resolve) => setTimeout(resolve));

    expect(screen.queryByText(/^Stock of/)).not.toBeInTheDocument();
  });

  it('closes the live stream when the page is left', () => {
    const { unmount } = render(Page);

    unmount();

    expect(live.close).toHaveBeenCalled();
  });
});

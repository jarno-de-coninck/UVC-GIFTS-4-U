/**
 * Component test for the Insights page.
 *
 * The calls to the API are mocked, so the test doesn't need the API gateway.
 *
 * @module tests/routes/insights/insightsPage
 */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi, onTestFinished } from 'vitest';
import { tick } from 'svelte';
import Page from '../../../src/routes/insights/+page.svelte';
import { fetchKpis, fetchPartnerPerformance, fetchPartnerProblems, fetchStock, fetchTrends } from '../../../src/lib/api.js';
import { defaultPeriod, toDayMonthYear } from '../../../src/lib/period.js';

/** The live stream of the mocked API: the test sends an update or checks that the page closed it. */
const live = vi.hoisted(() => ({ sendUpdate: () => {}, close: vi.fn() }));

vi.mock('../../../src/lib/api.js', () => ({
  fetchTrends: vi.fn().mockResolvedValue([]),
  fetchStock: vi.fn().mockResolvedValue([]),
  fetchKpis: vi.fn().mockResolvedValue([]),
  fetchPartnerPerformance: vi.fn().mockResolvedValue([]),
  fetchPartnerProblems: vi.fn().mockResolvedValue([]),
  subscribeToOrders: vi.fn((onChange: () => void) => {
    live.sendUpdate = onChange;
    return live.close;
  })
}));

/** Types a start date as DD-MM-YYYY, as the employee does. */
const chooseFrom = (value: string) => fireEvent.change(screen.getByLabelText('From'), { target: { value } });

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

  it('US-CT-36 AC2, AC3: shows the delays and errors per company it loaded from the API, and updates them live', async () => {
    vi.mocked(fetchPartnerPerformance)
      .mockResolvedValueOnce([{ partner: 'DHL', delays: 4, errors: 7 }])
      .mockResolvedValueOnce([{ partner: 'DHL', delays: 5, errors: 7 }]);
    render(Page);
    expect(await screen.findByRole('row', { name: 'DHL 4 7' })).toBeInTheDocument();

    // DHL reports a delay
    live.sendUpdate();

    expect(await screen.findByRole('row', { name: 'DHL 5 7' })).toBeInTheDocument();
  });

  it('keeps the delays and errors it showed when a reload fails', async () => {
    vi.mocked(fetchPartnerPerformance)
      .mockResolvedValueOnce([{ partner: 'DHL', delays: 4, errors: 7 }])
      .mockRejectedValueOnce(new Error('Could not load the delays and errors per company (500)'));
    render(Page);
    await screen.findByRole('row', { name: 'DHL 4 7' });

    live.sendUpdate();
    await new Promise((resolve) => setTimeout(resolve));

    expect(screen.getByRole('row', { name: 'DHL 4 7' })).toBeInTheDocument();
  });

  it('US-CT-36 AC1: loads the delays and errors of the period the employee chooses', async () => {
    render(Page);
    expect(fetchPartnerPerformance).toHaveBeenLastCalledWith(defaultPeriod());

    await chooseFrom('02-11-2026');

    expect(fetchPartnerPerformance).toHaveBeenLastCalledWith({ from: '2026-11-02', to: defaultPeriod().to });
  });

  it('US-CT-36 AC4: opens the list of a company for the period of the numbers, also while the chosen period is wrong', async () => {
    vi.mocked(fetchPartnerPerformance).mockResolvedValueOnce([{ partner: 'DHL', delays: 4, errors: 7 }]);
    render(Page);
    const dhl = await screen.findByRole('button', { name: 'DHL' });
    await chooseFrom('01-01-2099');

    await fireEvent.click(dhl);

    expect(fetchPartnerProblems).toHaveBeenLastCalledWith('DHL', defaultPeriod());
  });

  it('US-CT-35 AC1: says which period the KPIs are about', () => {
    render(Page);

    expect(screen.getByLabelText('From')).toHaveValue(toDayMonthYear(defaultPeriod().from));
    expect(screen.getByLabelText('To')).toHaveValue(toDayMonthYear(defaultPeriod().to));
  });

  it('US-CT-34 AC3: loads the trends and the KPIs of the period the employee chooses', async () => {
    render(Page);

    await chooseFrom('02-11-2026');

    const chosen = { from: '2026-11-02', to: defaultPeriod().to };
    expect(fetchTrends).toHaveBeenLastCalledWith(chosen, '');
    expect(fetchKpis).toHaveBeenLastCalledWith(chosen);
  });

  it.each([
    ['a start date after the end date', '01-01-2099', 'The start date must be on or before the end date.'],
    ['a period longer than 104 weeks', '01-01-2020', 'Choose a period of at most 104 weeks.'],
    ['a start date that is not a real date', '31-02-2026', 'Choose a start and an end date as DD-MM-YYYY.']
  ])('US-CT-34 AC3: says what to change and keeps what it shows for %s', async (_case, from, message) => {
    render(Page);
    await tick();
    vi.mocked(fetchTrends).mockClear();

    await chooseFrom(from);

    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(fetchTrends).not.toHaveBeenCalled();
  });

  it('US-CT-34 AC3: sends no period the API would refuse on a live update either', async () => {
    render(Page);
    await chooseFrom('01-01-2020');
    vi.mocked(fetchTrends).mockClear();

    live.sendUpdate();

    expect(fetchTrends).not.toHaveBeenCalled();
  });

  it('US-CT-34 AC3: loads again and hides the message once the period is fine', async () => {
    render(Page);
    await chooseFrom('01-01-2020');

    await chooseFrom('02-11-2026');

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(fetchTrends).toHaveBeenLastCalledWith({ from: '2026-11-02', to: defaultPeriod().to }, '');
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

/**
 * Component test for the Insights page.
 *
 * `fetchTrends`, `fetchKpis` and `subscribeToOrders` are mocked, so the test doesn't need the API gateway.
 *
 * @module tests/routes/insights/insightsPage
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import Page from '../../../src/routes/insights/+page.svelte';
import { fetchKpis, fetchTrends } from '../../../src/lib/api.js';

/** The live stream of the mocked API: the test sends an update or checks that the page closed it. */
const live = vi.hoisted(() => ({ sendUpdate: () => {}, close: vi.fn() }));

vi.mock('../../../src/lib/api.js', () => ({
  fetchTrends: vi.fn().mockResolvedValue([]),
  fetchKpis: vi.fn().mockResolvedValue([]),
  subscribeToOrders: vi.fn((onChange: () => void) => {
    live.sendUpdate = onChange;
    return live.close;
  })
}));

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

    expect(screen.getByText('Last 12 weeks')).toBeInTheDocument();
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

  it('closes the live stream when the page is left', () => {
    const { unmount } = render(Page);

    unmount();

    expect(live.close).toHaveBeenCalled();
  });
});

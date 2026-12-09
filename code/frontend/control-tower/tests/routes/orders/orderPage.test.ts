/**
 * Component test for the order detail page.
 *
 * `fetchOrder`, `fetchOrderEvents` and `subscribeToOrders` are mocked, so the test doesn't need the API gateway.
 *
 * @module tests/routes/orders/orderPage
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import Page from '../../../src/routes/orders/[orderId]/+page.svelte';
import { fetchOrder, fetchOrderEvents } from '../../../src/lib/api.js';
import { order, orderEvent } from '../../helpers/testData.js';

vi.mock('../../../src/lib/api.js', () => ({
  fetchOrder: vi.fn(),
  fetchOrderEvents: vi.fn().mockResolvedValue([]),
  // No live updates in these tests: a stream that never sends anything
  subscribeToOrders: vi.fn(() => () => {})
}));

/** Tests for US-CT-21: the detail page of one order. */
describe('order detail page', () => {
  it('US-CT-21 AC1: shows the order number and the current status', async () => {
    vi.mocked(fetchOrder).mockResolvedValue(order({ order_id: '1', order_number: 'G4U-1', current_status: 'PRINTING' }));

    render(Page, { props: { data: { orderId: '1' } } });

    expect(await screen.findByRole('heading', { name: 'G4U-1' })).toBeInTheDocument();
    expect(screen.getByText('Printing')).toBeInTheDocument();
    expect(fetchOrder).toHaveBeenCalledWith('1');
  });

  it('US-CT-21 AC2: shows the timeline of the order it loaded from the API', async () => {
    vi.mocked(fetchOrder).mockResolvedValue(order({ order_id: '1' }));
    vi.mocked(fetchOrderEvents).mockResolvedValueOnce([orderEvent({ event_type: 'print.started' })]);

    render(Page, { props: { data: { orderId: '1' } } });

    expect(await screen.findByText('Printing started')).toBeInTheDocument();
    expect(fetchOrderEvents).toHaveBeenCalledWith('1');
  });

  it('US-CT-21 AC2: still shows the order when its timeline fails to load', async () => {
    vi.mocked(fetchOrder).mockResolvedValue(order({ order_id: '1', order_number: 'G4U-1' }));
    vi.mocked(fetchOrderEvents).mockRejectedValueOnce(new Error('Could not load the events of the order (500)'));

    render(Page, { props: { data: { orderId: '1' } } });

    expect(await screen.findByRole('heading', { name: 'G4U-1' })).toBeInTheDocument();
  });

  it('links back to the overview', () => {
    vi.mocked(fetchOrder).mockResolvedValue(order());

    render(Page, { props: { data: { orderId: '1' } } });

    expect(screen.getByRole('link', { name: '← All orders' })).toHaveAttribute('href', '/');
  });
});

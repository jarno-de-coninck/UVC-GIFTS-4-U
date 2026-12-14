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
import type { OrderEvent } from '../../../src/lib/types.js';

/** The live stream of the mocked API: the test sends an update or checks that the page closed it. */
const live = vi.hoisted(() => ({ sendUpdate: () => {}, close: vi.fn() }));

vi.mock('../../../src/lib/api.js', () => ({
  fetchOrder: vi.fn(),
  fetchOrderEvents: vi.fn().mockResolvedValue([]),
  subscribeToOrders: vi.fn((onChange: () => void) => {
    live.sendUpdate = onChange;
    return live.close;
  })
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

  it('US-CT-21 AC6: adds a new event to the timeline after a live update, without a reload', async () => {
    const received = orderEvent({ event_id: '1', event_type: 'order.received' });
    vi.mocked(fetchOrder).mockResolvedValue(order({ order_id: '1' }));
    vi.mocked(fetchOrderEvents)
      .mockResolvedValueOnce([received])
      .mockResolvedValueOnce([received, orderEvent({ event_id: '2', event_type: 'print.started' })]);
    render(Page, { props: { data: { orderId: '1' } } });
    await screen.findByText('Order received');

    live.sendUpdate();

    expect(await screen.findByText('Printing started')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('US-CT-21 AC6: keeps the newest timeline when an older load finishes last', async () => {
    const received = orderEvent({ event_id: '1', event_type: 'order.received' });
    const started = orderEvent({ event_id: '2', event_type: 'print.started' });
    let finishOlderLoad: (events: OrderEvent[]) => void = () => {};
    vi.mocked(fetchOrder).mockResolvedValue(order({ order_id: '1' }));
    vi.mocked(fetchOrderEvents)
      .mockResolvedValueOnce([received])
      .mockReturnValueOnce(new Promise((resolve) => (finishOlderLoad = resolve)))
      .mockResolvedValueOnce([received, started]);
    render(Page, { props: { data: { orderId: '1' } } });
    await screen.findByText('Order received');

    // Two events in a burst: the second load finishes first, then the first one
    live.sendUpdate();
    live.sendUpdate();
    await screen.findByText('Printing started');
    finishOlderLoad([received]);
    await new Promise((resolve) => setTimeout(resolve));

    expect(screen.getByText('Printing started')).toBeInTheDocument();
  });

  it('US-CT-21 AC6: closes the live stream when the page is left', () => {
    vi.mocked(fetchOrder).mockResolvedValue(order());
    const { unmount } = render(Page, { props: { data: { orderId: '1' } } });

    unmount();

    expect(live.close).toHaveBeenCalled();
  });

  it('US-CT-21 AC7: shows "Order not found" for an unknown order', async () => {
    vi.mocked(fetchOrder).mockResolvedValue(null);
    // The API doesn't know its events either
    vi.mocked(fetchOrderEvents).mockRejectedValueOnce(new Error('Could not load the events of the order (404)'));

    render(Page, { props: { data: { orderId: 'unknown' } } });

    expect(await screen.findByRole('heading', { name: 'Order not found' })).toBeInTheDocument();
  });

  it('US-CT-21 AC7: does not say "Order not found" when the order fails to load for another reason', async () => {
    vi.mocked(fetchOrder).mockRejectedValue(new Error('Could not load the order (500)'));

    render(Page, { props: { data: { orderId: '1' } } });
    // Lets the failed load finish
    await new Promise((resolve) => setTimeout(resolve));

    expect(screen.queryByText('Order not found')).not.toBeInTheDocument();
  });

  it('US-CT-21 AC7: shows the order instead of the message once it is received, without a reload', async () => {
    vi.mocked(fetchOrder).mockResolvedValueOnce(null).mockResolvedValue(order({ order_id: '1', order_number: 'G4U-1' }));
    render(Page, { props: { data: { orderId: '1' } } });
    await screen.findByText('Order not found');

    live.sendUpdate();

    expect(await screen.findByRole('heading', { name: 'G4U-1' })).toBeInTheDocument();
    expect(screen.queryByText('Order not found')).not.toBeInTheDocument();
  });

  it('links back to the overview', () => {
    vi.mocked(fetchOrder).mockResolvedValue(order());

    render(Page, { props: { data: { orderId: '1' } } });

    expect(screen.getByRole('link', { name: '← All orders' })).toHaveAttribute('href', '/');
  });
});

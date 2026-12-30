/**
 * Component test for the order detail page.
 *
 * `fetchOrder`, `fetchOrderEvents` and `subscribeToOrders` are mocked, so the test doesn't need the API gateway.
 *
 * @module tests/routes/orders/orderPage
 */
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import Page from '../../../src/routes/orders/[orderId]/+page.svelte';
import { fetchOrder, fetchOrderEvents, flagOrder, sendMessage, setPriority, unflagOrder } from '../../../src/lib/api.js';
import { order, orderEvent, orderException, orderReturn } from '../../helpers/testData.js';
import type { OrderEvent, TrackedOrder } from '../../../src/lib/types.js';

/** The live stream of the mocked API: the test sends an update or checks that the page closed it. */
const live = vi.hoisted(() => ({ sendUpdate: () => {}, close: vi.fn() }));

vi.mock('../../../src/lib/api.js', () => ({
  fetchOrder: vi.fn(),
  fetchOrderEvents: vi.fn().mockResolvedValue([]),
  subscribeToOrders: vi.fn((onChange: () => void) => {
    live.sendUpdate = onChange;
    return live.close;
  }),
  setPriority: vi.fn(),
  saveNotes: vi.fn(),
  sendMessage: vi.fn(),
  flagOrder: vi.fn(),
  unflagOrder: vi.fn()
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

  it('US-CT-21 AC8: shows the saved note of the order in the notes field', async () => {
    vi.mocked(fetchOrder).mockResolvedValue(order({ order_id: '1', notes: 'Customer called about the colour' }));

    render(Page, { props: { data: { orderId: '1' } } });

    expect(await screen.findByRole('textbox', { name: 'Notes' })).toHaveValue('Customer called about the colour');
  });

  it('US-CT-32 AC1: sends a message about this order to a partner', async () => {
    vi.mocked(fetchOrder).mockResolvedValue(order({ order_id: '1', responsible_partner: 'DHL' }));
    render(Page, { props: { data: { orderId: '1' } } });

    await fireEvent.input(await screen.findByLabelText('Message'), { target: { value: 'Can you deliver before Friday?' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(sendMessage).toHaveBeenCalledWith('1', 'DHL', 'Can you deliver before Friday?');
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

  it('US-CT-09 AC3: shows the open issues of the order with when they were reported', async () => {
    vi.mocked(fetchOrder).mockResolvedValue(order({ open_exceptions: [orderException({ created_at: '2026-11-29T09:00:00.000Z' })] }));

    render(Page, { props: { data: { orderId: '1' } } });

    expect(await screen.findByRole('heading', { name: 'Issues' })).toBeInTheDocument();
    expect(screen.getByText('29 Nov, 10:00')).toBeInTheDocument();
  });

  it('US-CT-09 AC4: shows no Issues card for an order without open issues', async () => {
    vi.mocked(fetchOrder).mockResolvedValue(order({ order_number: 'G4U-1', open_exceptions: [] }));

    render(Page, { props: { data: { orderId: '1' } } });
    await screen.findByRole('heading', { name: 'G4U-1' });

    expect(screen.queryByRole('heading', { name: 'Issues' })).not.toBeInTheDocument();
  });

  it('US-CT-12 AC2: shows the reason and agreed outcome of the return of the order', async () => {
    vi.mocked(fetchOrder).mockResolvedValue(order({ latest_return: orderReturn({ reason: 'WRONG_PRODUCT', outcome: 'REFUND' }) }));

    render(Page, { props: { data: { orderId: '1' } } });

    expect(await screen.findByRole('heading', { name: 'Return' })).toBeInTheDocument();
    expect(screen.getByText('Wrong product')).toBeInTheDocument();
    expect(screen.getByText('Refund agreed')).toBeInTheDocument();
  });

  it('US-CT-12 AC4: shows no return card for an order without a return', async () => {
    vi.mocked(fetchOrder).mockResolvedValue(order({ order_number: 'G4U-1', latest_return: null }));

    render(Page, { props: { data: { orderId: '1' } } });
    await screen.findByRole('heading', { name: 'G4U-1' });

    expect(screen.queryByRole('heading', { name: 'Return' })).not.toBeInTheDocument();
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

  it('US-CT-16 AC1: marks the order as a priority order right after the employee saves it', async () => {
    const normal = order({ order_id: '1', customer_type: 'B2C', is_priority: false });
    const priority = { ...normal, is_priority: true };
    // The API returns the saved priority from then on, also to the load after saving
    vi.mocked(fetchOrder).mockResolvedValueOnce(normal).mockResolvedValue(priority);
    vi.mocked(setPriority).mockResolvedValueOnce(priority);
    render(Page, { props: { data: { orderId: '1' } } });
    await fireEvent.click(await screen.findByRole('button', { name: 'Change priority' }));

    await fireEvent.click(screen.getByRole('radio', { name: 'Priority' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Priority saved');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // The yellow B2C badge with the star, and its text for screen readers
    expect(screen.getByText('B2C').parentElement).toHaveClass('bg-yellow');
    expect(screen.getByText('Priority order')).toBeInTheDocument();
  });

  it('US-CT-16 AC1: keeps the new priority when a load that started before the save finishes after it', async () => {
    const normal = order({ order_id: '1', customer_type: 'B2C', is_priority: false });
    const priority = { ...normal, is_priority: true };
    let finishOlderLoad: (loaded: TrackedOrder) => void = () => {};
    vi.mocked(fetchOrder)
      .mockResolvedValueOnce(normal)
      .mockReturnValueOnce(new Promise((resolve) => (finishOlderLoad = resolve)))
      .mockResolvedValue(priority);
    vi.mocked(setPriority).mockResolvedValueOnce(priority);
    render(Page, { props: { data: { orderId: '1' } } });
    await fireEvent.click(await screen.findByRole('button', { name: 'Change priority' }));

    // An event arrives while the dialog is open; its load is still on its way when the employee saves
    live.sendUpdate();
    await fireEvent.click(screen.getByRole('radio', { name: 'Priority' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByRole('status');
    finishOlderLoad(normal);
    await new Promise((resolve) => setTimeout(resolve));

    expect(screen.getByText('B2C').parentElement).toHaveClass('bg-yellow');
  });

  it('US-CT-16 AC1: does not let the employee change the priority of a delivered order, and says why', async () => {
    vi.mocked(fetchOrder).mockResolvedValue(order({ order_id: '1', current_status: 'DELIVERED' }));

    render(Page, { props: { data: { orderId: '1' } } });

    const changePriority = await screen.findByRole('button', { name: 'Change priority' });
    expect(changePriority).toBeDisabled();
    expect(changePriority).toHaveAccessibleDescription('Only possible for an open order.');
  });

  it('US-CT-25 AC1: shows the order as flagged right after the employee flags it', async () => {
    const unflagged = order({ order_id: '1' });
    const flagged = { ...unflagged, is_flagged: true };
    vi.mocked(fetchOrder).mockResolvedValueOnce(unflagged).mockResolvedValue(flagged);
    vi.mocked(flagOrder).mockResolvedValueOnce(flagged);
    render(Page, { props: { data: { orderId: '1' } } });
    await fireEvent.click(await screen.findByRole('button', { name: 'Flag order' }));

    await fireEvent.input(screen.getByLabelText('Issue'), { target: { value: 'Wrong logo' } });
    await fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Flag order' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Order flagged');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Flagged')).toBeInTheDocument();
    // A flagged order can't be flagged again, only its flag removed
    expect(screen.queryByRole('button', { name: 'Flag order' })).not.toBeInTheDocument();
  });

  it('US-CT-25 AC1: also flags a delivered order', async () => {
    vi.mocked(fetchOrder).mockResolvedValue(order({ order_id: '1', current_status: 'DELIVERED' }));

    render(Page, { props: { data: { orderId: '1' } } });

    expect(await screen.findByRole('button', { name: 'Flag order' })).toBeEnabled();
  });

  it('US-CT-25 AC5: removes the flag with "Remove flag"', async () => {
    const flagged = order({ order_id: '1', is_flagged: true });
    const unflagged = { ...flagged, is_flagged: false };
    vi.mocked(fetchOrder).mockResolvedValueOnce(flagged).mockResolvedValue(unflagged);
    vi.mocked(unflagOrder).mockResolvedValueOnce(unflagged);
    render(Page, { props: { data: { orderId: '1' } } });

    await fireEvent.click(await screen.findByRole('button', { name: 'Remove flag' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Flag removed');
    expect(unflagOrder).toHaveBeenCalledWith('1');
    expect(screen.queryByText('Flagged')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Flag order' })).toBeInTheDocument();
  });

  it('keeps the flag and says so when it could not be removed', async () => {
    vi.mocked(fetchOrder).mockResolvedValue(order({ order_id: '1', is_flagged: true }));
    vi.mocked(unflagOrder).mockRejectedValueOnce(new Error('Could not remove the flag (500)'));
    render(Page, { props: { data: { orderId: '1' } } });

    await fireEvent.click(await screen.findByRole('button', { name: 'Remove flag' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('The flag could not be removed. Try again.');
    expect(screen.getByText('Flagged')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove flag' })).toBeEnabled();
  });
});

/**
 * Component test for the overview page.
 *
 * `fetchOrders`, `fetchStock` and `subscribeToOrders` are mocked, so the test doesn't need the API gateway.
 *
 * @module tests/routes/page
 */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import Page from '../../src/routes/+page.svelte';
import { fetchOrders, fetchStock } from '../../src/lib/api.js';
import { order, stockItem } from '../helpers/testData.js';
import type { TrackedOrder } from '../../src/lib/types.js';

/** The live stream of the mocked API: the test sends an update or checks that the page closed it. */
const live = vi.hoisted(() => ({ sendUpdate: () => {}, close: vi.fn() }));

// vi.mock runs before the imports, so the test data is imported inside it
vi.mock('../../src/lib/api.js', async () => {
  const { order } = await import('../helpers/testData.js');
  return {
    fetchOrders: vi.fn().mockResolvedValue([order()]),
    fetchStock: vi.fn().mockResolvedValue([]),
    subscribeToOrders: vi.fn((onChange: () => void) => {
      live.sendUpdate = onChange;
      return live.close;
    })
  };
});

/** Waits for a status in the orders table; the status filter has the same labels as options. */
const findStatusInTable = (label: string) => screen.findByText(label, { selector: 'td *' });

/** Selects a status in the status filter, or '' for all statuses. */
const selectStatus = (value: string) => fireEvent.change(screen.getByLabelText('Status'), { target: { value } });

/** Two open orders with different statuses. */
const printing = order({ order_id: '1', order_number: 'G4U-1', current_status: 'PRINTING' });
const inTransit = order({ order_id: '2', order_number: 'G4U-2', current_status: 'IN_TRANSIT' });

/** Tests for the overview page. */
describe('overview page', () => {
  it('shows the Orders heading', () => {
    render(Page);

    expect(screen.getByRole('heading', { name: 'Orders' })).toBeInTheDocument();
  });

  it('shows the orders it loaded from the API', async () => {
    render(Page);

    expect(await screen.findByText('G4U-2026-000123')).toBeInTheDocument();
  });

  it('US-CT-02 AC1: shows a new status after a live update, without a reload', async () => {
    vi.mocked(fetchOrders)
      .mockResolvedValueOnce([order({ current_status: 'PRINTING' })])
      .mockResolvedValueOnce([order({ current_status: 'READY_TO_SHIP' })]);
    render(Page);
    await findStatusInTable('Printing');

    live.sendUpdate();

    expect(await findStatusInTable('Ready to ship')).toBeInTheDocument();
  });

  it('US-CT-02 AC1: keeps the newest status when an older load finishes last', async () => {
    let finishOlderLoad: (orders: TrackedOrder[]) => void = () => {};
    vi.mocked(fetchOrders)
      .mockResolvedValueOnce([order({ current_status: 'PRINTING' })])
      .mockReturnValueOnce(new Promise((resolve) => (finishOlderLoad = resolve)))
      .mockResolvedValueOnce([order({ current_status: 'READY_TO_SHIP' })]);
    render(Page);
    await findStatusInTable('Printing');

    // Two events in a burst: the second load finishes first, then the first one
    live.sendUpdate();
    live.sendUpdate();
    await findStatusInTable('Ready to ship');
    finishOlderLoad([order({ current_status: 'PRINTING' })]);
    await new Promise((resolve) => setTimeout(resolve));

    expect(screen.getByText('Ready to ship', { selector: 'td *' })).toBeInTheDocument();
  });

  it('US-CT-02 AC1: closes the live stream when the page is left', () => {
    const { unmount } = render(Page);

    unmount();

    expect(live.close).toHaveBeenCalled();
  });

  it('US-CT-02 AC2: shows a new order after a live update, without a reload', async () => {
    const first = order({ order_id: '1', order_number: 'G4U-1' });
    vi.mocked(fetchOrders)
      .mockResolvedValueOnce([first])
      .mockResolvedValueOnce([first, order({ order_id: '2', order_number: 'G4U-2' })]);
    render(Page);
    await screen.findByText('G4U-1');

    live.sendUpdate();

    expect(await screen.findByText('G4U-2')).toBeInTheDocument();
  });

  it('US-CT-13 AC1: shows only the orders of the selected status', async () => {
    vi.mocked(fetchOrders).mockResolvedValueOnce([printing, inTransit]).mockResolvedValueOnce([inTransit]);
    render(Page);
    await screen.findByText('G4U-1');

    await selectStatus('IN_TRANSIT');

    expect(await screen.findByText('G4U-2')).toBeInTheDocument();
    expect(screen.queryByText('G4U-1')).not.toBeInTheDocument();
    // The API filters, so orders on later pages are found too
    expect(fetchOrders).toHaveBeenLastCalledWith('IN_TRANSIT');
  });

  it('US-CT-13 AC1: shows no orders of the old status when the new status fails to load', async () => {
    vi.mocked(fetchOrders)
      .mockResolvedValueOnce([printing, inTransit])
      .mockRejectedValueOnce(new Error('Could not load the orders (500)'));
    render(Page);
    await screen.findByText('G4U-1');

    await selectStatus('IN_TRANSIT');

    // A filter is active, so the message names it (US-CT-13 AC3)
    expect(await screen.findByText('No open orders with this status')).toBeInTheDocument();
    expect(screen.queryByText('G4U-1')).not.toBeInTheDocument();
  });

  it('US-CT-13 AC1: keeps the selected status after a live update', async () => {
    vi.mocked(fetchOrders)
      .mockResolvedValueOnce([printing, inTransit])
      .mockResolvedValueOnce([inTransit])
      .mockResolvedValueOnce([inTransit]);
    render(Page);
    await screen.findByText('G4U-1');
    await selectStatus('IN_TRANSIT');

    live.sendUpdate();

    expect(fetchOrders).toHaveBeenLastCalledWith('IN_TRANSIT');
    expect(await screen.findByText('G4U-2')).toBeInTheDocument();
  });

  it('US-CT-22 AC1: shows the stock it loaded from the API next to the orders', async () => {
    vi.mocked(fetchStock).mockResolvedValueOnce([stockItem({ product_name: 'Mug', current_stock: 48 })]);

    render(Page);

    expect(await screen.findByText('Mug')).toBeInTheDocument();
    expect(screen.getByText(/^48 \//)).toBeInTheDocument();
  });

  it('US-CT-22 AC1: still shows the orders when the stock fails to load', async () => {
    vi.mocked(fetchStock).mockRejectedValueOnce(new Error('Could not load the stock (500)'));

    render(Page);

    expect(await screen.findByText('G4U-2026-000123')).toBeInTheDocument();
  });
});

/**
 * Component test for the overview page.
 *
 * `fetchOrders`, `fetchStock`, `fetchRestockOrders` and `subscribeToOrders` are mocked, so the test doesn't need the API gateway.
 *
 * @module tests/routes/page
 */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi, beforeEach, onTestFinished } from 'vitest';
import Page from '../../src/routes/+page.svelte';
import { fetchOrders, fetchRestockOrders, fetchStock } from '../../src/lib/api.js';
import { order, orderException, orderReturn, ordersPage, restockOverview, stockItem } from '../helpers/testData.js';
// As ListPage, because Page is the overview page under test
import type { Page as ListPage, TrackedOrder } from '../../src/lib/types.js';

/** The live stream of the mocked API: the test sends an update or checks that the page closed it. */
const live = vi.hoisted(() => ({ sendUpdate: () => {}, close: vi.fn() }));

// vi.mock runs before the imports, so the test data is imported inside it
vi.mock('../../src/lib/api.js', async () => {
  const { order, ordersPage } = await import('../helpers/testData.js');
  return {
    fetchOrders: vi.fn().mockResolvedValue(ordersPage(order())),
    fetchStock: vi.fn().mockResolvedValue([]),
    fetchRestockOrders: vi.fn().mockResolvedValue([]),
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

/** The key the page saves the status filter under. */
const FILTER_KEY = 'control-tower.status-filter';

/** The key the page saves the page size under. */
const PAGE_SIZE_KEY = 'control-tower.page-size';

/** The key the page saves the page shown under, in sessionStorage. */
const PAGE_KEY = 'control-tower.page';

/** A page with these orders, out of this many open orders on all pages together. */
const pageOf = (total: number, ...orders: TrackedOrder[]) => ({ ...ordersPage(...orders), total });

/** Clicks Next under the orders table. */
const clickNext = () => fireEvent.click(screen.getByRole('button', { name: 'Next' }));

/** Selects how many orders one page shows. */
const selectPageSize = (value: string) => fireEvent.change(screen.getByLabelText('Orders per page'), { target: { value } });

/** Tests for the overview page. */
describe('overview page', () => {
  beforeEach(() => {
    // The page saves the selected status, so a test must not start with the filter of the test before it
    localStorage.clear();
    // The page saves the page shown too
    sessionStorage.clear();
    // Previous and Next scroll to stay in place, but jsdom has no scrolling: it would warn in every paging test
    vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
  });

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
      .mockResolvedValueOnce(ordersPage(order({ current_status: 'PRINTING' })))
      .mockResolvedValueOnce(ordersPage(order({ current_status: 'READY_TO_SHIP' })));
    render(Page);
    await findStatusInTable('Printing');

    live.sendUpdate();

    expect(await findStatusInTable('Ready to ship')).toBeInTheDocument();
  });

  it('US-CT-02 AC1: keeps the newest status when an older load finishes last', async () => {
    let finishOlderLoad: (orders: ListPage<TrackedOrder>) => void = () => {};
    vi.mocked(fetchOrders)
      .mockResolvedValueOnce(ordersPage(order({ current_status: 'PRINTING' })))
      .mockReturnValueOnce(new Promise((resolve) => (finishOlderLoad = resolve)))
      .mockResolvedValueOnce(ordersPage(order({ current_status: 'READY_TO_SHIP' })));
    render(Page);
    await findStatusInTable('Printing');

    // Two events in a burst: the second load finishes first, then the first one
    live.sendUpdate();
    live.sendUpdate();
    await findStatusInTable('Ready to ship');
    finishOlderLoad(ordersPage(order({ current_status: 'PRINTING' })));
    await new Promise((resolve) => setTimeout(resolve));

    expect(screen.getByText('Ready to ship', { selector: 'td *' })).toBeInTheDocument();
  });

  it('US-CT-02 AC1: closes the live stream when the page is left', () => {
    const { unmount } = render(Page);

    unmount();

    expect(live.close).toHaveBeenCalled();
  });

  it('US-CT-09 AC5: shows a new issue after a live update, without a reload', async () => {
    vi.mocked(fetchOrders)
      .mockResolvedValueOnce(ordersPage(order({ order_number: 'G4U-1', open_exceptions: [] })))
      .mockResolvedValueOnce(ordersPage(order({ order_number: 'G4U-1', open_exceptions: [orderException({ exception_type: 'LOST_PACKAGE' })] })));
    render(Page);
    await screen.findByText('G4U-1');

    live.sendUpdate();

    expect(await screen.findByText('Lost package · DHL')).toBeInTheDocument();
  });

  it('US-CT-02 AC2: shows a new order after a live update, without a reload', async () => {
    const first = order({ order_id: '1', order_number: 'G4U-1' });
    vi.mocked(fetchOrders)
      .mockResolvedValueOnce(ordersPage(first))
      .mockResolvedValueOnce(ordersPage(first, order({ order_id: '2', order_number: 'G4U-2' })));
    render(Page);
    await screen.findByText('G4U-1');

    live.sendUpdate();

    expect(await screen.findByText('G4U-2')).toBeInTheDocument();
  });

  it('US-CT-02 AC3: removes a delivered order after a live update, without a reload, and keeps the other orders', async () => {
    const stillOpen = order({ order_id: '2', order_number: 'G4U-2' });
    vi.mocked(fetchOrders)
      .mockResolvedValueOnce(ordersPage(order({ order_id: '1', order_number: 'G4U-1' }), stillOpen))
      // GET /orders leaves out a delivered order
      .mockResolvedValueOnce(ordersPage(stillOpen));
    render(Page);
    await screen.findByText('G4U-1');

    live.sendUpdate();

    await vi.waitFor(() => expect(screen.queryByText('G4U-1')).not.toBeInTheDocument());
    expect(screen.getByText('G4U-2')).toBeInTheDocument();
  });

  it('US-CT-02 AC4: shows the time of the new event as the last update after a live update, without a reload', async () => {
    vi.mocked(fetchOrders)
      .mockResolvedValueOnce(ordersPage(order({ last_updated_at: '2026-11-26T14:03:00.000Z' })))
      .mockResolvedValueOnce(ordersPage(order({ last_updated_at: '2026-11-29T09:00:00.000Z' })));
    render(Page);
    await screen.findByText('26 Nov, 15:03');

    live.sendUpdate();

    expect(await screen.findByText('29 Nov, 10:00')).toBeInTheDocument();
    expect(screen.queryByText('26 Nov, 15:03')).not.toBeInTheDocument();
  });

  it('US-CT-02 AC5: shows the new responsible partner after a live update, without a reload', async () => {
    // The Warehouse sends the print order, so PRINTZ has to act next
    vi.mocked(fetchOrders)
      .mockResolvedValueOnce(ordersPage(order({ responsible_partner: 'WAREHOUSE' })))
      .mockResolvedValueOnce(ordersPage(order({ responsible_partner: 'PRINTZ' })));
    render(Page);
    // In the table only: other parts of the page can name a partner too
    await screen.findByText('Warehouse', { selector: 'td' });

    live.sendUpdate();

    expect(await screen.findByText('PRINTZ', { selector: 'td' })).toBeInTheDocument();
    expect(screen.queryByText('Warehouse', { selector: 'td' })).not.toBeInTheDocument();
  });

  it('US-CT-12 AC5: updates the return label after a live update, without a reload', async () => {
    vi.mocked(fetchOrders)
      .mockResolvedValueOnce(ordersPage(order({ latest_return: orderReturn({ step: 'REQUESTED', outcome: null }) })))
      .mockResolvedValueOnce(ordersPage(order({ latest_return: orderReturn({ step: 'ASSESSED' }) })));
    render(Page);
    await screen.findByText('Return requested');

    live.sendUpdate();

    expect(await screen.findByText('Return assessed')).toBeInTheDocument();
    expect(screen.queryByText('Return requested')).not.toBeInTheDocument();
  });

  it('US-CT-13 AC1: shows only the orders of the selected status', async () => {
    vi.mocked(fetchOrders).mockResolvedValueOnce(ordersPage(printing, inTransit)).mockResolvedValueOnce(ordersPage(inTransit));
    render(Page);
    await screen.findByText('G4U-1');

    await selectStatus('IN_TRANSIT');

    expect(await screen.findByText('G4U-2')).toBeInTheDocument();
    expect(screen.queryByText('G4U-1')).not.toBeInTheDocument();
    // The API filters, so orders on later pages are found too
    expect(fetchOrders).toHaveBeenLastCalledWith('IN_TRANSIT', 1, 25);
  });

  it('US-CT-13 AC1: shows no orders of the old status when the new status fails to load', async () => {
    vi.mocked(fetchOrders)
      .mockResolvedValueOnce(ordersPage(printing, inTransit))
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
      .mockResolvedValueOnce(ordersPage(printing, inTransit))
      .mockResolvedValueOnce(ordersPage(inTransit))
      .mockResolvedValueOnce(ordersPage(inTransit));
    render(Page);
    await screen.findByText('G4U-1');
    await selectStatus('IN_TRANSIT');

    live.sendUpdate();

    expect(fetchOrders).toHaveBeenLastCalledWith('IN_TRANSIT', 1, 25);
    expect(await screen.findByText('G4U-2')).toBeInTheDocument();
  });

  it('US-CT-13 AC2: shows all open orders again with "All statuses"', async () => {
    vi.mocked(fetchOrders)
      .mockResolvedValueOnce(ordersPage(printing, inTransit))
      .mockResolvedValueOnce(ordersPage(inTransit))
      .mockResolvedValueOnce(ordersPage(printing, inTransit));
    render(Page);
    await screen.findByText('G4U-1');
    await selectStatus('IN_TRANSIT');
    await screen.findByText('G4U-2');

    await selectStatus('');

    expect(await screen.findByText('G4U-1')).toBeInTheDocument();
    expect(screen.getByText('G4U-2')).toBeInTheDocument();
    expect(fetchOrders).toHaveBeenLastCalledWith('', 1, 25);
  });

  it('US-CT-13 AC3: shows "No open orders with this status" when no order has the selected status', async () => {
    vi.mocked(fetchOrders).mockResolvedValueOnce(ordersPage(printing)).mockResolvedValueOnce(ordersPage());
    render(Page);
    await screen.findByText('G4U-1');

    await selectStatus('STOCK_RESERVED');

    expect(await screen.findByText('No open orders with this status')).toBeInTheDocument();
  });

  it('US-CT-13 AC4: removes an order from the filtered list when it moves to another status, without a reload', async () => {
    vi.mocked(fetchOrders)
      .mockResolvedValueOnce(ordersPage(printing, inTransit))
      .mockResolvedValueOnce(ordersPage(printing))
      // The order is ready to ship now, so the API no longer returns it for PRINTING
      .mockResolvedValueOnce(ordersPage());
    render(Page);
    await screen.findByText('G4U-1');
    await selectStatus('PRINTING');
    await screen.findByText('G4U-1');

    live.sendUpdate();

    expect(await screen.findByText('No open orders with this status')).toBeInTheDocument();
    expect(screen.queryByText('G4U-1')).not.toBeInTheDocument();
  });

  it('US-CT-13 AC5: opens with the filter that was selected before the reload', async () => {
    localStorage.setItem(FILTER_KEY, 'IN_TRANSIT');
    vi.mocked(fetchOrders).mockResolvedValueOnce(ordersPage(inTransit));

    render(Page);

    expect(await screen.findByText('G4U-2')).toBeInTheDocument();
    expect(screen.getByLabelText('Status')).toHaveValue('IN_TRANSIT');
    expect(fetchOrders).toHaveBeenLastCalledWith('IN_TRANSIT', 1, 25);
  });

  it('US-CT-13 AC5: saves every selected filter, also "All statuses"', async () => {
    render(Page);

    await selectStatus('PRINTING');
    expect(localStorage.getItem(FILTER_KEY)).toBe('PRINTING');

    await selectStatus('');
    expect(localStorage.getItem(FILTER_KEY)).toBe('');
  });

  it('still shows and filters the orders when the browser blocks storage', async () => {
    const blocked = () => {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    };
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    // Also when the test fails, so the tests after it get a working localStorage
    onTestFinished(() => {
      getItem.mockRestore();
      setItem.mockRestore();
    });
    vi.mocked(fetchOrders).mockResolvedValueOnce(ordersPage(printing, inTransit)).mockResolvedValueOnce(ordersPage(inTransit));
    render(Page);
    await screen.findByText('G4U-1');

    await selectStatus('IN_TRANSIT');

    expect(await screen.findByText('G4U-2')).toBeInTheDocument();
    expect(screen.queryByText('G4U-1')).not.toBeInTheDocument();
  });

  it('opens with all statuses when the saved filter is no status of the overview', async () => {
    // Delivered orders are never in the overview, so it is not in the dropdown either
    localStorage.setItem(FILTER_KEY, 'DELIVERED');

    render(Page);

    expect(screen.getByLabelText('Status')).toHaveValue('');
    expect(fetchOrders).toHaveBeenLastCalledWith('', 1, 25);
  });

  it('US-CT-01 AC1: shows the next page of orders with Next', async () => {
    vi.mocked(fetchOrders).mockResolvedValueOnce(pageOf(30, printing)).mockResolvedValueOnce(pageOf(30, inTransit));
    render(Page);
    await screen.findByText('G4U-1');

    await clickNext();

    expect(await screen.findByText('G4U-2')).toBeInTheDocument();
    expect(screen.queryByText('G4U-1')).not.toBeInTheDocument();
    expect(screen.getByText('Orders 26–30 of 30')).toBeInTheDocument();
    expect(fetchOrders).toHaveBeenLastCalledWith('', 2, 25);
  });

  it('US-CT-01 AC1: keeps Previous and Next in place on screen when the next page is longer', async () => {
    vi.mocked(fetchOrders).mockResolvedValueOnce(pageOf(30, printing)).mockResolvedValueOnce(pageOf(30, inTransit));
    render(Page);
    await screen.findByText('G4U-1');
    // jsdom has no layout: the bar is 800px from the top before the load and 1000px after it
    const bar = screen.getByRole('navigation', { name: 'Pages of orders' }).parentElement!;
    vi.spyOn(bar, 'getBoundingClientRect')
      .mockReturnValueOnce({ top: 800 } as DOMRect)
      .mockReturnValueOnce({ top: 1000 } as DOMRect);

    await clickNext();

    await vi.waitFor(() => expect(window.scrollBy).toHaveBeenCalledWith(0, 200));
  });

  it('US-CT-01 AC1: still shows the next page when a live update comes in while it loads', async () => {
    let finishNext: (orders: ListPage<TrackedOrder>) => void = () => {};
    vi.mocked(fetchOrders)
      .mockResolvedValueOnce(pageOf(30, printing))
      .mockReturnValueOnce(new Promise((resolve) => (finishNext = resolve)))
      .mockResolvedValueOnce(pageOf(30, inTransit));
    render(Page);
    await screen.findByText('G4U-1');

    await clickNext();
    live.sendUpdate();

    expect(await screen.findByText('Orders 26–30 of 30')).toBeInTheDocument();
    expect(screen.getByText('G4U-2')).toBeInTheDocument();
    expect(fetchOrders).toHaveBeenLastCalledWith('', 2, 25);
    // The load of Next finishes last: the newer load already showed its page
    finishNext(pageOf(30, inTransit));
  });

  it('does not scroll when the overview is left while a page loads', async () => {
    let finishNext: (orders: ListPage<TrackedOrder>) => void = () => {};
    vi.mocked(fetchOrders)
      .mockResolvedValueOnce(pageOf(30, printing))
      .mockReturnValueOnce(new Promise((resolve) => (finishNext = resolve)));
    const { unmount } = render(Page);
    await screen.findByText('G4U-1');
    await clickNext();

    // The employee opens an order before page 2 has loaded
    unmount();
    finishNext(pageOf(30, inTransit));
    await new Promise((resolve) => setTimeout(resolve));

    expect(window.scrollBy).not.toHaveBeenCalled();
  });

  it('US-CT-01 AC1: keeps the page shown after a live update', async () => {
    vi.mocked(fetchOrders)
      .mockResolvedValueOnce(pageOf(30, printing))
      .mockResolvedValueOnce(pageOf(30, inTransit))
      .mockResolvedValueOnce(pageOf(30, inTransit));
    render(Page);
    await screen.findByText('G4U-1');
    await clickNext();
    await screen.findByText('Orders 26–30 of 30');

    live.sendUpdate();

    await vi.waitFor(() => expect(fetchOrders).toHaveBeenLastCalledWith('', 2, 25));
    expect(screen.getByText('Orders 26–30 of 30')).toBeInTheDocument();
  });

  it('US-CT-01 AC1: keeps the page shown when the next page fails to load', async () => {
    vi.mocked(fetchOrders)
      .mockResolvedValueOnce(pageOf(30, printing))
      .mockRejectedValueOnce(new Error('Could not load the orders (500)'));
    render(Page);
    await screen.findByText('G4U-1');

    await clickNext();
    await new Promise((resolve) => setTimeout(resolve));

    expect(screen.getByText('G4U-1')).toBeInTheDocument();
    expect(screen.getByText('Orders 1–25 of 30')).toBeInTheDocument();
  });

  it('US-CT-01 AC1: shows the new last page when a live update empties the page shown', async () => {
    vi.mocked(fetchOrders)
      .mockResolvedValueOnce(pageOf(26, printing))
      .mockResolvedValueOnce(pageOf(26, inTransit))
      // G4U-2 was delivered: 25 open orders are left, so page 2 is empty
      .mockResolvedValueOnce(pageOf(25))
      .mockResolvedValueOnce(pageOf(25, printing));
    render(Page);
    await screen.findByText('G4U-1');
    await clickNext();
    await screen.findByText('G4U-2');

    live.sendUpdate();

    expect(await screen.findByText('G4U-1')).toBeInTheDocument();
    expect(screen.getByText('Orders 1–25 of 25')).toBeInTheDocument();
    expect(fetchOrders).toHaveBeenLastCalledWith('', 1, 25);
  });

  it('US-CT-01 AC1: shows the first page of the new status', async () => {
    vi.mocked(fetchOrders)
      .mockResolvedValueOnce(pageOf(30, printing))
      .mockResolvedValueOnce(pageOf(30, inTransit))
      .mockResolvedValueOnce(pageOf(1, inTransit));
    render(Page);
    await screen.findByText('G4U-1');
    await clickNext();
    await screen.findByText('Orders 26–30 of 30');

    await selectStatus('IN_TRANSIT');

    expect(await screen.findByText('Orders 1–1 of 1')).toBeInTheDocument();
    expect(fetchOrders).toHaveBeenLastCalledWith('IN_TRANSIT', 1, 25);
  });

  it('US-CT-01 AC1: shows the chosen number of orders per page, from the first page, and saves it', async () => {
    vi.mocked(fetchOrders)
      .mockResolvedValueOnce(pageOf(60, printing))
      .mockResolvedValueOnce(pageOf(60, inTransit))
      .mockResolvedValueOnce(pageOf(60, printing, inTransit));
    render(Page);
    await screen.findByText('G4U-1');
    await clickNext();
    await screen.findByText('Orders 26–50 of 60');

    await selectPageSize('50');

    expect(await screen.findByText('Orders 1–50 of 60')).toBeInTheDocument();
    expect(fetchOrders).toHaveBeenLastCalledWith('', 1, 50);
    expect(localStorage.getItem(PAGE_SIZE_KEY)).toBe('50');
  });

  it('US-CT-01 AC1: disables Previous when the first page of the new status fails to load', async () => {
    vi.mocked(fetchOrders)
      .mockResolvedValueOnce(pageOf(30, printing))
      .mockResolvedValueOnce(pageOf(30, inTransit))
      .mockRejectedValueOnce(new Error('Could not load the orders (500)'));
    render(Page);
    await screen.findByText('G4U-1');
    await clickNext();
    await screen.findByText('Orders 26–30 of 30');

    await selectStatus('IN_TRANSIT');

    expect(await screen.findByText('No open orders with this status')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
  });

  it('US-CT-01 AC1: saves the page shown, so coming back from an order shows it again', async () => {
    vi.mocked(fetchOrders).mockResolvedValueOnce(pageOf(30, printing)).mockResolvedValueOnce(pageOf(30, inTransit));
    render(Page);
    await screen.findByText('G4U-1');

    await clickNext();

    await vi.waitFor(() => expect(sessionStorage.getItem(PAGE_KEY)).toBe('2'));
  });

  it('US-CT-01 AC1: opens on the page shown before the overview was left', async () => {
    sessionStorage.setItem(PAGE_KEY, '2');
    vi.mocked(fetchOrders).mockResolvedValueOnce(pageOf(30, inTransit));

    render(Page);

    expect(await screen.findByText('Orders 26–30 of 30')).toBeInTheDocument();
    expect(fetchOrders).toHaveBeenLastCalledWith('', 2, 25);
  });

  it('opens on the first page when the saved page is no page number', () => {
    sessionStorage.setItem(PAGE_KEY, 'abc');

    render(Page);

    expect(fetchOrders).toHaveBeenLastCalledWith('', 1, 25);
  });

  it('US-CT-01 AC1: opens with the page size that was selected before the reload', () => {
    localStorage.setItem(PAGE_SIZE_KEY, '100');

    render(Page);

    expect(screen.getByLabelText('Orders per page')).toHaveValue('100');
    expect(fetchOrders).toHaveBeenLastCalledWith('', 1, 100);
  });

  it('opens with 25 orders per page when the saved page size is no size of the dropdown', () => {
    localStorage.setItem(PAGE_SIZE_KEY, '1000');

    render(Page);

    expect(screen.getByLabelText('Orders per page')).toHaveValue('25');
    expect(fetchOrders).toHaveBeenLastCalledWith('', 1, 25);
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

  it('US-CT-24 AC6: shows the open restock orders it loaded from the API, named after the stock', async () => {
    vi.mocked(fetchStock).mockResolvedValueOnce([stockItem({ sku: 'MUG-WHT-330ML-001', product_name: 'Mug' })]);
    vi.mocked(fetchRestockOrders).mockResolvedValueOnce([restockOverview({ sku: 'MUG-WHT-330ML-001', quantity_ordered: 500 })]);

    render(Page);

    expect(await screen.findByText('Mug ×500')).toBeInTheDocument();
    expect(screen.getByText('Expected delivery 10 Dec')).toBeInTheDocument();
  });

  it('US-CT-24 AC3: shows a new delay of a restock order after a live update, without a reload', async () => {
    vi.mocked(fetchRestockOrders)
      .mockResolvedValueOnce([restockOverview()])
      .mockResolvedValueOnce([restockOverview({ delay_reason: 'Stuck in customs', expected_delivery_date: '2026-12-17T12:00:00.000Z' })]);
    render(Page);
    await screen.findByText('Expected delivery 10 Dec');

    live.sendUpdate();

    expect(await screen.findByText('Stuck in customs')).toBeInTheDocument();
    expect(screen.getByText('New expected delivery 17 Dec')).toBeInTheDocument();
  });

  it('US-CT-24 AC6: still shows the orders and stock when the restock orders fail to load', async () => {
    vi.mocked(fetchStock).mockResolvedValueOnce([stockItem({ product_name: 'Mug', current_stock: 48 })]);
    vi.mocked(fetchRestockOrders).mockRejectedValueOnce(new Error('Could not load the restock orders (500)'));

    render(Page);

    expect(await screen.findByText('G4U-2026-000123')).toBeInTheDocument();
    expect(screen.getByText(/^48 \//)).toBeInTheDocument();
    expect(screen.getByText('No open restock orders')).toBeInTheDocument();
  });
});

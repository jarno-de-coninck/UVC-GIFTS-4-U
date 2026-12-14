/**
 * Component tests for the Restock orders page.
 *
 * `fetchRestockOrders` and `subscribeToRestockOrders` are mocked, so the tests don't need the API gateway.
 *
 * @module tests/routes/page
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import Page from '../../src/routes/+page.svelte';
import { fetchRestockOrders } from '../../src/lib/api/hkApi.js';
import { restockOrder } from '../helpers/testData.js';
import type { RestockOrder } from '../../src/lib/types.js';

/** The live stream of the mocked API: the test sends an update or checks that the page closed it. */
const live = vi.hoisted(() => ({ sendUpdate: () => {}, close: vi.fn() }));

vi.mock('../../src/lib/api/hkApi.js', () => ({
  fetchRestockOrders: vi.fn(),
  subscribeToRestockOrders: vi.fn((onChange: () => void) => {
    live.sendUpdate = onChange;
    return live.close;
  })
}));

const FIRST_ID = 'aaaaaaaa-1111-4111-8111-111111111111';
const SECOND_ID = 'bbbbbbbb-2222-4222-8222-222222222222';

/** Tests for the Restock orders page. */
describe('restock orders page', () => {
  it('shows the Restock orders heading', () => {
    vi.mocked(fetchRestockOrders).mockResolvedValue([]);

    render(Page);

    expect(screen.getByRole('heading', { level: 1, name: 'Restock orders' })).toBeInTheDocument();
  });

  it('US-HK-06 AC1: shows the restock orders it loaded from the API in a table', async () => {
    vi.mocked(fetchRestockOrders).mockResolvedValue([restockOrder()]);

    render(Page);

    expect(await screen.findByRole('table')).toHaveTextContent(FIRST_ID);
  });

  it('shows an empty state when there are no restock orders', async () => {
    vi.mocked(fetchRestockOrders).mockResolvedValue([]);

    render(Page);

    expect(await screen.findByText(/No restock orders yet/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows an error message when the API cannot be reached', async () => {
    vi.mocked(fetchRestockOrders).mockRejectedValue(new TypeError('Failed to fetch'));

    render(Page);

    expect(await screen.findByRole('alert')).toHaveTextContent('The restock orders could not be loaded');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('US-HK-06 AC2: shows a new restock order after a live update, without a reload', async () => {
    const second = restockOrder({ restock_order_id: SECOND_ID });
    vi.mocked(fetchRestockOrders).mockResolvedValueOnce([restockOrder()]).mockResolvedValueOnce([second, restockOrder()]);
    render(Page);
    await screen.findByText(FIRST_ID);

    live.sendUpdate();

    expect(await screen.findByText(SECOND_ID)).toBeInTheDocument();
  });

  it('US-HK-06 AC2: keeps the newest list when an older load finishes last', async () => {
    let finishOlderLoad: (orders: RestockOrder[]) => void = () => {};
    vi.mocked(fetchRestockOrders)
      .mockResolvedValueOnce([restockOrder()])
      .mockReturnValueOnce(new Promise((resolve) => (finishOlderLoad = resolve)))
      .mockResolvedValueOnce([restockOrder({ restock_order_id: SECOND_ID })]);
    render(Page);
    await screen.findByText(FIRST_ID);

    // Two changes in a burst: the second load finishes first, then the first one
    live.sendUpdate();
    live.sendUpdate();
    await screen.findByText(SECOND_ID);
    finishOlderLoad([restockOrder()]);
    await new Promise((resolve) => setTimeout(resolve));

    expect(screen.getByText(SECOND_ID)).toBeInTheDocument();
    expect(screen.queryByText(FIRST_ID)).not.toBeInTheDocument();
  });

  it('US-HK-06 AC2: keeps the table when a reload fails', async () => {
    vi.mocked(fetchRestockOrders).mockResolvedValueOnce([restockOrder()]).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    render(Page);
    await screen.findByText(FIRST_ID);

    live.sendUpdate();
    await new Promise((resolve) => setTimeout(resolve));

    expect(screen.getByText(FIRST_ID)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('US-HK-06 AC2: closes the live stream when the page is left', () => {
    vi.mocked(fetchRestockOrders).mockResolvedValue([]);
    const { unmount } = render(Page);

    unmount();

    expect(live.close).toHaveBeenCalled();
  });
});

/**
 * Component tests for the Restock orders page.
 *
 * The calls of `hkApi` are mocked, so the tests don't need the API gateway.
 *
 * @module tests/routes/page
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import Page from '../../src/routes/+page.svelte';
import { delayRestockOrder, dispatchRestockOrder, fetchRestockOrders } from '../../src/lib/api/hkApi.js';
import { RefusedError } from '../../src/lib/errors.js';
import { restockOrder } from '../helpers/testData.js';
import type { RestockOrder } from '../../src/lib/types.js';

/** The live stream of the mocked API: the test sends an update or checks that the page closed it. */
const live = vi.hoisted(() => ({ sendUpdate: () => {}, close: vi.fn() }));

vi.mock('../../src/lib/api/hkApi.js', () => ({
  fetchRestockOrders: vi.fn(),
  dispatchRestockOrder: vi.fn(),
  delayRestockOrder: vi.fn(),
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

  describe('dispatching (US-HK-06 AC3)', () => {
    /** Shows one partly dispatched order (20 of 50) and waits for its row. */
    const showPartlyDispatchedOrder = async () => {
      vi.mocked(fetchRestockOrders).mockResolvedValue([restockOrder({ status: 'PARTIALLY_DISPATCHED', quantity_dispatched: 20 })]);
      render(Page);
      return screen.findByRole('button', { name: 'Dispatch MUG-WHT-330ML-001' });
    };

    it('sends the open quantity and shows the new status in the table', async () => {
      vi.mocked(dispatchRestockOrder).mockResolvedValue(restockOrder({ status: 'DISPATCHED', quantity_dispatched: 50 }));
      const button = await showPartlyDispatchedOrder();

      await fireEvent.click(button);

      expect(dispatchRestockOrder).toHaveBeenCalledWith(FIRST_ID, 30);
      const row = screen.getAllByRole('row')[1]!;
      expect(await within(row).findByText('Dispatched')).toBeInTheDocument();
      expect(within(row).queryByRole('button')).not.toBeInTheDocument();
    });

    it('disables the button while the request runs', async () => {
      vi.mocked(dispatchRestockOrder).mockReturnValue(new Promise(() => {}));
      const button = await showPartlyDispatchedOrder();

      await fireEvent.click(button);

      expect(button).toBeDisabled();
    });

    it("shows the API's message when HK refuses", async () => {
      vi.mocked(dispatchRestockOrder).mockRejectedValue(new RefusedError(`Restock order ${FIRST_ID} is already fully dispatched`));
      const button = await showPartlyDispatchedOrder();

      await fireEvent.click(button);

      expect(await screen.findByRole('alert')).toHaveTextContent(`Restock order ${FIRST_ID} is already fully dispatched`);
      expect(screen.getByRole('table')).toBeInTheDocument();
      expect(button).toBeEnabled();
    });

    it('removes an old refusal once a live update shows the latest state', async () => {
      vi.mocked(dispatchRestockOrder).mockRejectedValue(new RefusedError(`Restock order ${FIRST_ID} is already fully dispatched`));
      const button = await showPartlyDispatchedOrder();
      await fireEvent.click(button);
      await screen.findByRole('alert');
      vi.mocked(fetchRestockOrders).mockResolvedValue([restockOrder({ status: 'DISPATCHED', quantity_dispatched: 50 })]);

      live.sendUpdate();

      await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
      expect(within(screen.getAllByRole('row')[1]!).getByText('Dispatched')).toBeInTheDocument();
    });

    it.each([
      ['the API cannot be reached', new TypeError('Failed to fetch')],
      ['HK is down behind the gateway', new Error('Could not dispatch the restock order (502)')]
    ])('shows a plain message when %s', async (_case, error) => {
      vi.mocked(dispatchRestockOrder).mockRejectedValue(error);
      const button = await showPartlyDispatchedOrder();

      await fireEvent.click(button);

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'The restock order could not be dispatched. Check that the HK Export API is running and try again.'
      );
    });
  });

  describe('dispatch delay (US-HK-07)', () => {
    /** Shows the given orders, opens the delay form of the one with this SKU and returns the button that opened it. */
    const openDelayForm = async (orders: RestockOrder[], sku = 'MUG-WHT-330ML-001') => {
      vi.mocked(fetchRestockOrders).mockResolvedValue(orders);
      render(Page);
      const button = await screen.findByRole('button', { name: `Dispatch delay ${sku}` });
      // A real click focuses the button; fireEvent doesn't
      button.focus();
      await fireEvent.click(button);
      return button;
    };

    it('AC1: saves the delay as a time problem and shows the new expected delivery date in the row', async () => {
      vi.mocked(delayRestockOrder).mockResolvedValue(restockOrder({ expected_delivery_date: '2026-12-19T10:00:00.000Z' }));
      const button = await openDelayForm([restockOrder()]);

      await fireEvent.input(screen.getByLabelText('Reason'), { target: { value: 'Production running late' } });
      await fireEvent.input(screen.getByLabelText('New expected delivery date'), { target: { value: '2026-12-19' } });
      await fireEvent.click(screen.getByRole('button', { name: 'Save delay' }));

      expect(delayRestockOrder).toHaveBeenCalledWith(FIRST_ID, {
        reason: 'Production running late',
        problem_dimension: 'TIME',
        delay_days: 3
      });
      expect(await within(screen.getAllByRole('row')[1]!).findByText('19 Dec 2026')).toBeInTheDocument();
      expect(screen.queryByRole('form')).not.toBeInTheDocument();
      expect(button).toHaveFocus();
    });

    it('closes the form on Cancel and puts the focus back on the button that opened it', async () => {
      const button = await openDelayForm([restockOrder()]);

      await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

      expect(screen.queryByRole('form')).not.toBeInTheDocument();
      expect(button).toHaveFocus();
    });

    it('starts a new form when the delay of another order is opened', async () => {
      const second = restockOrder({
        restock_order_id: SECOND_ID,
        sku: 'TSH-WHT-S-001',
        expected_delivery_date: '2026-12-20T10:00:00.000Z'
      });
      await openDelayForm([restockOrder(), second]);
      await fireEvent.input(screen.getByLabelText('Reason'), { target: { value: 'Production running late' } });

      await fireEvent.click(screen.getByRole('button', { name: 'Dispatch delay TSH-WHT-S-001' }));

      expect(screen.getByRole('form', { name: 'Dispatch delay for TSH-WHT-S-001' })).toBeInTheDocument();
      expect(screen.getByLabelText('Reason')).toHaveValue('');
      expect(screen.getByLabelText('New expected delivery date')).toHaveValue('2026-12-20');
    });
  });
});

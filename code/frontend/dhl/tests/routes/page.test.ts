/**
 * Component tests for the Shipments page.
 *
 * The calls of `dhlApi` are mocked, so the tests don't need the API gateway.
 *
 * @module tests/routes/page
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import { fetchShipments } from '../../src/lib/api/dhlApi.js';
import type { Shipment } from '../../src/lib/types.js';
import Page from '../../src/routes/+page.svelte';
import { otherShipment, shipment } from '../helpers/testData.js';

/** The live stream of the mocked API: the test sends an update or checks that the page closed it. */
const live = vi.hoisted(() => ({ sendUpdate: () => {}, close: vi.fn() }));

vi.mock('../../src/lib/api/dhlApi.js', () => ({
  fetchShipments: vi.fn(),
  subscribeToShipments: vi.fn((onChange: () => void) => {
    live.sendUpdate = onChange;
    return live.close;
  })
}));

/** Tests for loading and refreshing the shipments. */
describe('shipments page', () => {
  it('US-DHL-05 AC1: shows the shipments it loaded in a table', async () => {
    vi.mocked(fetchShipments).mockResolvedValue([shipment()]);

    render(Page);

    expect(screen.getByRole('heading', { level: 1, name: 'Shipments' })).toBeInTheDocument();
    expect(await screen.findByRole('table')).toHaveTextContent('DHL-K7QW2M9XRT');
  });

  it('shows an empty state when there are no shipments', async () => {
    vi.mocked(fetchShipments).mockResolvedValue([]);

    render(Page);

    expect(await screen.findByText(/No shipments yet/)).toBeInTheDocument();
  });

  it('shows an error message when the API cannot be reached', async () => {
    vi.mocked(fetchShipments).mockRejectedValue(new TypeError('Failed to fetch'));

    render(Page);

    expect(await screen.findByRole('alert')).toHaveTextContent('The shipments could not be loaded');
  });

  it('US-DHL-05 AC2: shows a new shipment after a live update, without a reload', async () => {
    vi.mocked(fetchShipments).mockResolvedValueOnce([shipment()]).mockResolvedValueOnce([otherShipment(), shipment()]);
    render(Page);
    await screen.findByText('DHL-K7QW2M9XRT');

    live.sendUpdate();

    expect(await screen.findByText('DHL-ABCDEFGH23')).toBeInTheDocument();
  });

  it('keeps the newest list when an older load finishes last', async () => {
    let finishOlderLoad: (shipments: Shipment[]) => void = () => {};
    vi.mocked(fetchShipments)
      .mockResolvedValueOnce([shipment()])
      .mockReturnValueOnce(new Promise((resolve) => (finishOlderLoad = resolve)))
      .mockResolvedValueOnce([otherShipment()]);
    render(Page);
    await screen.findByText('DHL-K7QW2M9XRT');

    live.sendUpdate();
    live.sendUpdate();
    await screen.findByText('DHL-ABCDEFGH23');
    finishOlderLoad([shipment()]);
    await new Promise((resolve) => setTimeout(resolve));

    expect(screen.queryByText('DHL-K7QW2M9XRT')).not.toBeInTheDocument();
  });

  it('keeps the table when a reload fails', async () => {
    vi.mocked(fetchShipments).mockResolvedValueOnce([shipment()]).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    render(Page);
    await screen.findByText('DHL-K7QW2M9XRT');

    live.sendUpdate();
    await new Promise((resolve) => setTimeout(resolve));

    expect(screen.getByText('DHL-K7QW2M9XRT')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('closes the live stream when the page is left', () => {
    vi.mocked(fetchShipments).mockResolvedValue([]);
    const { unmount } = render(Page);

    unmount();

    expect(live.close).toHaveBeenCalled();
  });
});

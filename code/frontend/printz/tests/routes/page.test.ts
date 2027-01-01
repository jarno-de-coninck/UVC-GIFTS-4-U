/**
 * Component tests for the Print queue page.
 *
 * The calls of `printzApi` are mocked, so the tests don't need the API gateway.
 *
 * @module tests/routes/page
 */
import { render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import Page from '../../src/routes/+page.svelte';
import { fetchPrintQueue } from '../../src/lib/api/printzApi.js';
import { printJob } from '../helpers/testData.js';
import type { PrintJob } from '../../src/lib/types.js';

/** The live stream of the mocked API: the test sends an update or checks that the page closed it. */
const live = vi.hoisted(() => ({ sendUpdate: () => {}, close: vi.fn() }));

vi.mock('../../src/lib/api/printzApi.js', () => ({
  fetchPrintQueue: vi.fn(),
  subscribeToPrintJobs: vi.fn((onChange: () => void) => {
    live.sendUpdate = onChange;
    return live.close;
  })
}));

/** Tests for the Print queue page. */
describe('print queue page', () => {
  beforeEach(() => {
    // Every test sets its own answers of the API, without calls left over from the test before
    vi.mocked(fetchPrintQueue).mockReset();
    live.close.mockClear();
  });

  it('US-PZ-07 AC1: shows the Print queue heading', () => {
    vi.mocked(fetchPrintQueue).mockResolvedValue([]);

    render(Page);

    expect(screen.getByRole('heading', { level: 1, name: 'Print queue' })).toBeInTheDocument();
  });

  it('US-PZ-08 AC1: shows the print jobs it loaded from the API in a table', async () => {
    vi.mocked(fetchPrintQueue).mockResolvedValue([printJob()]);

    render(Page);

    expect(await screen.findByRole('table')).toHaveTextContent('G4U-2026-000123');
  });

  it('shows an empty state when there are no print jobs', async () => {
    vi.mocked(fetchPrintQueue).mockResolvedValue([]);

    render(Page);

    expect(await screen.findByText(/No print jobs yet/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows neither the empty state nor an error while loading', () => {
    vi.mocked(fetchPrintQueue).mockReturnValue(new Promise(() => {}));

    render(Page);

    expect(screen.queryByText(/No print jobs yet/)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows an error message when the API cannot be reached', async () => {
    vi.mocked(fetchPrintQueue).mockRejectedValue(new TypeError('Failed to fetch'));

    render(Page);

    expect(await screen.findByRole('alert')).toHaveTextContent('The print queue could not be loaded');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('US-PZ-08 AC3: shows a new status after a live update, without a reload', async () => {
    vi.mocked(fetchPrintQueue).mockResolvedValueOnce([printJob()]).mockResolvedValueOnce([printJob({ status: 'PRINTING' })]);
    render(Page);
    await screen.findByText('Queued');

    live.sendUpdate();

    expect(await screen.findByText('Printing')).toBeInTheDocument();
    expect(screen.queryByText('Queued')).not.toBeInTheDocument();
  });

  it('US-PZ-08 AC3: keeps the newest queue when an older load finishes last', async () => {
    let finishOlderLoad: (jobs: PrintJob[]) => void = () => {};
    vi.mocked(fetchPrintQueue)
      .mockResolvedValueOnce([printJob()])
      .mockReturnValueOnce(new Promise((resolve) => (finishOlderLoad = resolve)))
      .mockResolvedValueOnce([printJob({ status: 'PRINTED' })]);
    render(Page);
    await screen.findByText('Queued');

    live.sendUpdate();
    live.sendUpdate();
    await screen.findByText('Printed');
    finishOlderLoad([printJob({ status: 'PRINTING' })]);

    await waitFor(() => expect(screen.getByText('Printed')).toBeInTheDocument());
    expect(screen.queryByText('Printing')).not.toBeInTheDocument();
  });

  it('US-PZ-08 AC3: keeps the table when a reload fails', async () => {
    vi.mocked(fetchPrintQueue).mockResolvedValueOnce([printJob()]).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    render(Page);
    await screen.findByText('Queued');

    live.sendUpdate();

    await waitFor(() => expect(fetchPrintQueue).toHaveBeenCalledTimes(2));
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('US-PZ-08 AC3: closes the live stream when the page is left', () => {
    vi.mocked(fetchPrintQueue).mockResolvedValue([]);
    const { unmount } = render(Page);

    unmount();

    expect(live.close).toHaveBeenCalled();
  });
});

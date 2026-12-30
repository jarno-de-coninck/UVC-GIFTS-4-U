/**
 * Component test for the Issues page.
 *
 * The calls to the API are mocked, so the test doesn't need the API gateway.
 *
 * @module tests/routes/issues/issuesPage
 */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import IssuesPage from '../../../src/routes/issues/+page.svelte';
import { fetchExceptions, updateException } from '../../../src/lib/api.js';
import { listedException } from '../../helpers/testData.js';
import type { ListedException, Page } from '../../../src/lib/types.js';

/** The live stream of the mocked API: the test sends an update or checks that the page closed it. */
const live = vi.hoisted(() => ({ sendUpdate: () => {}, close: vi.fn() }));

vi.mock('../../../src/lib/api.js', () => ({
  fetchExceptions: vi.fn(),
  updateException: vi.fn(),
  subscribeToOrders: vi.fn((onChange: () => void) => {
    live.sendUpdate = onChange;
    return live.close;
  })
}));

/** A page of the list with one issue on this order, out of 60 issues. */
const pageWith = (orderNumber: string, overrides: Partial<Page<ListedException>> = {}): Page<ListedException> => ({
  data: [listedException({ order_number: orderNumber })],
  page: 1,
  page_size: 25,
  total: 60,
  ...overrides
});

/** Waits until every finished load is on screen. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

/** Chooses a follow-up status in the filter. */
const filterOn = (status: string) => fireEvent.change(screen.getByLabelText('Follow-up'), { target: { value: status } });

/** Tests for the Issues page (US-CT-31). */
describe('issues page', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(fetchExceptions).mockResolvedValue(pageWith('G4U-1'));
  });

  it('US-CT-31 AC5: lists all active issues when it is opened, and nothing about an empty list before that', async () => {
    render(IssuesPage);

    expect(screen.getByRole('heading', { name: 'Issues' })).toBeInTheDocument();
    expect(screen.getByLabelText('Follow-up')).toHaveDisplayValue('All active issues');
    expect(screen.queryByText('No active issues')).not.toBeInTheDocument();
    expect(await screen.findByText('G4U-1')).toBeInTheDocument();
    expect(fetchExceptions).toHaveBeenCalledWith('', 1, 25);
  });

  it('US-CT-31 AC5: filters on follow-up status, from the first page', async () => {
    render(IssuesPage);
    await screen.findByText('G4U-1');
    await fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    vi.mocked(fetchExceptions).mockResolvedValue(pageWith('G4U-2'));

    await filterOn('IN_PROGRESS');

    expect(await screen.findByText('G4U-2')).toBeInTheDocument();
    expect(fetchExceptions).toHaveBeenLastCalledWith('IN_PROGRESS', 1, 25);
  });

  it('says why the list is empty when no issue has the chosen status', async () => {
    render(IssuesPage);
    vi.mocked(fetchExceptions).mockResolvedValue(pageWith('', { data: [], total: 0 }));

    await filterOn('RESOLVED');

    expect(await screen.findByText('No issues with this follow-up status')).toBeInTheDocument();
  });

  it('does not show the issues of another status when loading the filter fails', async () => {
    render(IssuesPage);
    await screen.findByText('G4U-1');
    vi.mocked(fetchExceptions).mockRejectedValue(new Error('Could not load the issues (500)'));

    await filterOn('RESOLVED');
    await settle();

    expect(screen.queryByText('G4U-1')).not.toBeInTheDocument();
  });

  it('shows a new issue after a live update, with the same filter', async () => {
    render(IssuesPage);
    await filterOn('OPEN');
    await screen.findByText('G4U-1');
    vi.mocked(fetchExceptions).mockResolvedValue(pageWith('G4U-2'));

    live.sendUpdate();

    expect(await screen.findByText('G4U-2')).toBeInTheDocument();
    expect(fetchExceptions).toHaveBeenLastCalledWith('OPEN', 1, 25);
  });

  it('keeps the newest list when an older load finishes last', async () => {
    let finishOlderLoad: (list: Page<ListedException>) => void = () => {};
    render(IssuesPage);
    await screen.findByText('G4U-1');
    vi.mocked(fetchExceptions)
      .mockReturnValueOnce(new Promise((resolve) => (finishOlderLoad = resolve)))
      .mockResolvedValueOnce(pageWith('G4U-3'));

    live.sendUpdate();
    live.sendUpdate();
    await screen.findByText('G4U-3');
    finishOlderLoad(pageWith('G4U-2'));
    await settle();

    expect(screen.getByText('G4U-3')).toBeInTheDocument();
  });

  it('keeps the last list when a live update fails to load', async () => {
    render(IssuesPage);
    await screen.findByText('G4U-1');
    vi.mocked(fetchExceptions).mockRejectedValue(new Error('Could not load the issues (500)'));

    live.sendUpdate();
    await settle();

    expect(screen.getByText('G4U-1')).toBeInTheDocument();
  });

  it('shows the new last page when its own page became empty', async () => {
    vi.mocked(fetchExceptions).mockImplementation(async (_followUp, page = 1) => pageWith(`G4U-page-${page}`, { page }));
    render(IssuesPage);
    await screen.findByText('G4U-page-1');
    await fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('G4U-page-2');
    // Only 25 issues are left, so page 2 is empty
    vi.mocked(fetchExceptions).mockImplementation(async (_followUp, page = 1) =>
      pageWith('G4U-last', { page, total: 25, ...(page > 1 && { data: [] }) })
    );

    live.sendUpdate();

    expect(await screen.findByText('G4U-last')).toBeInTheDocument();
    expect(screen.getByText('Issues 1–25 of 25')).toBeInTheDocument();
  });

  it('shows the same filter, page and page size again after going back from an order', async () => {
    const left = render(IssuesPage);
    await filterOn('OPEN');
    await screen.findByText('G4U-1');
    await fireEvent.change(screen.getByLabelText('Issues per page'), { target: { value: '50' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    const saved = left.component.snapshot.capture();
    left.unmount();

    // SvelteKit gives the saved place to the new page
    const { component } = render(IssuesPage);
    component.snapshot.restore(saved);
    await settle();

    expect(fetchExceptions).toHaveBeenLastCalledWith('OPEN', 2, 50);
    expect(screen.getByLabelText('Follow-up')).toHaveValue('OPEN');
  });

  it('US-CT-31 AC1, AC3: saves a change of an issue; says so when that fails, until a change is saved again', async () => {
    const issue = listedException();
    render(IssuesPage);
    const followUp = await screen.findByLabelText(/^Follow-up: Lost package/);
    vi.mocked(updateException).mockRejectedValueOnce(new Error('Could not change the issue (500)'));

    await fireEvent.change(followUp, { target: { value: 'IN_PROGRESS' } });
    expect(await screen.findByRole('alert')).toHaveTextContent('The change could not be saved. Try again.');
    expect(followUp).toHaveValue('OPEN');

    await fireEvent.change(followUp, { target: { value: 'IN_PROGRESS' } });
    await settle();

    expect(updateException).toHaveBeenLastCalledWith(issue.exception_id, { follow_up_status: 'IN_PROGRESS' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('removes the message about a failed change when another list is chosen', async () => {
    vi.mocked(updateException).mockRejectedValue(new Error('Could not change the issue (500)'));
    render(IssuesPage);
    await fireEvent.change(await screen.findByLabelText(/^Follow-up: Lost package/), { target: { value: 'RESOLVED' } });
    await screen.findByRole('alert');

    await filterOn('OPEN');

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('closes the live stream when the page is left', () => {
    const { unmount } = render(IssuesPage);

    unmount();

    expect(live.close).toHaveBeenCalled();
  });
});

/**
 * Component tests for the Print queue page.
 *
 * The calls of `printzApi` are mocked, so the tests don't need the API gateway.
 *
 * @module tests/routes/page
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import Page from '../../src/routes/+page.svelte';
import {
  advancePrintJob,
  confirmMachineRepair,
  fetchCapacity,
  fetchMachineState,
  fetchPrintQueue,
  printAgain,
  reportPrintFailed,
  setCapacity,
  simulateMachineBreakdown
} from '../../src/lib/api/printzApi.js';
import { RefusedError } from '../../src/lib/errors.js';
import { printJob } from '../helpers/testData.js';
import type { PrintJob } from '../../src/lib/types.js';

/** The live stream of the mocked API: the test sends an update or checks that the page closed it. */
const live = vi.hoisted(() => ({ sendUpdate: () => {}, close: vi.fn() }));

vi.mock('../../src/lib/api/printzApi.js', () => ({
  fetchPrintQueue: vi.fn(),
  advancePrintJob: vi.fn(),
  fetchMachineState: vi.fn(),
  fetchCapacity: vi.fn(),
  setCapacity: vi.fn(),
  confirmMachineRepair: vi.fn(),
  reportPrintFailed: vi.fn(),
  printAgain: vi.fn(),
  simulateMachineBreakdown: vi.fn(),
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
    vi.mocked(advancePrintJob).mockReset();
    vi.mocked(reportPrintFailed).mockReset();
    vi.mocked(printAgain).mockReset();
    vi.mocked(simulateMachineBreakdown).mockReset();
    vi.mocked(confirmMachineRepair).mockReset();
    // The printer works, unless a test breaks it down
    vi.mocked(fetchMachineState).mockReset().mockResolvedValue({ status: 'WORKING' });
    // No day has a capacity, unless a test sets one
    vi.mocked(fetchCapacity).mockReset().mockResolvedValue([]);
    vi.mocked(setCapacity).mockReset();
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

  describe('advance (US-PZ-02)', () => {
    it('moves a queued job to printing and shows the new status right away', async () => {
      vi.mocked(fetchPrintQueue).mockResolvedValue([printJob()]);
      vi.mocked(advancePrintJob).mockResolvedValue(printJob({ status: 'PRINTING' }));
      render(Page);

      await fireEvent.click(await screen.findByRole('button', { name: /^Start printing/ }));

      expect(advancePrintJob).toHaveBeenCalledWith('aaaaaaaa-1111-4111-8111-111111111111');
      expect(await screen.findByText('Printing')).toBeInTheDocument();
    });

    it("shows the API's message when PRINTZ refuses", async () => {
      const message = 'Print job aaaaaaaa-1111-4111-8111-111111111111 is WAITING_FOR_BLANKS, so it cannot be advanced yet';
      vi.mocked(fetchPrintQueue).mockResolvedValue([printJob()]);
      vi.mocked(advancePrintJob).mockRejectedValue(new RefusedError(message));
      render(Page);

      await fireEvent.click(await screen.findByRole('button', { name: /^Start printing/ }));

      expect(await screen.findByRole('alert')).toHaveTextContent(message);
    });

    it('shows a plain message when the API cannot be reached', async () => {
      vi.mocked(fetchPrintQueue).mockResolvedValue([printJob()]);
      vi.mocked(advancePrintJob).mockRejectedValue(new TypeError('Failed to fetch'));
      render(Page);

      await fireEvent.click(await screen.findByRole('button', { name: /^Start printing/ }));

      expect(await screen.findByRole('alert')).toHaveTextContent('could not be moved to its next step. Check that the PRINTZ API is running');
    });

    it('removes an old refusal once a live update shows the latest state', async () => {
      vi.mocked(fetchPrintQueue).mockResolvedValue([printJob()]);
      vi.mocked(advancePrintJob).mockRejectedValue(new RefusedError('Refused'));
      render(Page);
      await fireEvent.click(await screen.findByRole('button', { name: /^Start printing/ }));
      await screen.findByRole('alert');

      live.sendUpdate();

      await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    });
  });

  describe('print failed (US-PZ-10 AC1)', () => {
    it('saves the chosen reason, closes the form and shows the job as failed', async () => {
      vi.mocked(fetchPrintQueue)
        .mockResolvedValueOnce([printJob({ status: 'PRINTING' })])
        .mockResolvedValue([printJob({ status: 'FAILED' })]);
      vi.mocked(reportPrintFailed).mockResolvedValue({ affected_order_ids: ['8e7d6c5b-4a39-4281-9f0e-1d2c3b4a5f6e'] });
      render(Page);

      await fireEvent.click(await screen.findByRole('button', { name: /^Print failed/ }));
      await fireEvent.change(screen.getByRole('combobox', { name: 'Reason' }), { target: { value: 'The colours are wrong' } });
      await fireEvent.click(screen.getByRole('button', { name: 'Mark as failed' }));

      expect(reportPrintFailed).toHaveBeenCalledWith('aaaaaaaa-1111-4111-8111-111111111111', 'The colours are wrong');
      expect(await screen.findByText('Failed')).toBeInTheDocument();
      expect(screen.queryByRole('form', { name: /^Print failed/ })).not.toBeInTheDocument();
      // US-PZ-12 AC3: a confirmation with the time it was sent
      expect(screen.getByRole('status')).toHaveTextContent(/^Failed print of G4U-2026-000123 sent at \d{2}:\d{2}:\d{2}\.$/);
    });

    it('closes the form on Cancel and puts the focus back on the button that opened it', async () => {
      vi.mocked(fetchPrintQueue).mockResolvedValue([printJob({ status: 'PRINTING' })]);
      render(Page);
      const opener = await screen.findByRole('button', { name: /^Print failed/ });
      opener.focus();

      await fireEvent.click(opener);
      await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

      expect(screen.queryByRole('form', { name: /^Print failed/ })).not.toBeInTheDocument();
      expect(opener).toHaveFocus();
    });
  });

  describe('print again (US-PZ-10 AC3)', () => {
    it('puts a failed job back in the queue and shows it as queued', async () => {
      vi.mocked(fetchPrintQueue).mockResolvedValue([printJob({ status: 'FAILED' })]);
      vi.mocked(printAgain).mockResolvedValue(printJob({ status: 'QUEUED', is_reprint: true }));
      render(Page);

      await fireEvent.click(await screen.findByRole('button', { name: /^Print again/ }));

      expect(printAgain).toHaveBeenCalledWith('aaaaaaaa-1111-4111-8111-111111111111');
      expect(await screen.findByText('Queued')).toBeInTheDocument();
    });
  });

  describe('machine breakdown (US-PZ-09 AC1)', () => {
    /** Opens the form, fills it in and sends it. */
    async function reportBreakdown(reason: string, hours: string) {
      await fireEvent.click(await screen.findByRole('button', { name: 'Machine breakdown' }));
      await fireEvent.change(screen.getByRole('combobox', { name: 'Reason' }), { target: { value: reason } });
      await fireEvent.input(screen.getByRole('spinbutton', { name: 'Expected repair time (hours)' }), {
        target: { value: hours }
      });
      await fireEvent.click(screen.getByRole('button', { name: 'Report breakdown' }));
    }

    it('saves the breakdown, shows the new date and confirms it with the time it was sent', async () => {
      vi.mocked(fetchPrintQueue)
        .mockResolvedValueOnce([printJob()])
        .mockResolvedValue([printJob({ expected_ready_date: '2026-12-17T10:00:00.000Z' })]);
      vi.mocked(simulateMachineBreakdown).mockResolvedValue({ affected_order_ids: ['8e7d6c5b-4a39-4281-9f0e-1d2c3b4a5f6e'] });
      render(Page);

      await reportBreakdown('The print head broke down', '24');

      expect(simulateMachineBreakdown).toHaveBeenCalledWith('The print head broke down', 24);
      expect(await screen.findByText('17 Dec 2026')).toBeInTheDocument();
      expect(screen.queryByRole('form', { name: 'Machine breakdown' })).not.toBeInTheDocument();
      // US-PZ-12 AC3
      expect(screen.getByRole('status')).toHaveTextContent(
        /^Machine breakdown sent at \d{2}:\d{2}:\d{2}\. 1 order is delayed by 24 hours\.$/
      );
    });

    it('says so when no order was delayed', async () => {
      vi.mocked(fetchPrintQueue).mockResolvedValue([printJob({ status: 'READY_TO_SHIP' })]);
      vi.mocked(simulateMachineBreakdown).mockResolvedValue({ affected_order_ids: [] });
      render(Page);

      await reportBreakdown('The printer is jammed', '1');

      expect(await screen.findByRole('status')).toHaveTextContent(
        'No order was delayed, because no job was queued or printing.'
      );
    });

    it('opens one form at a time', async () => {
      vi.mocked(fetchPrintQueue).mockResolvedValue([printJob({ status: 'PRINTING' })]);
      render(Page);

      await fireEvent.click(await screen.findByRole('button', { name: /^Print failed/ }));
      await fireEvent.click(screen.getByRole('button', { name: 'Machine breakdown' }));

      // The form of the daily capacity is always there; of the scenario forms only one is open
      expect(screen.getAllByRole('form').filter((form) => form.getAttribute('aria-label') !== 'Set the daily capacity')).toHaveLength(1);
      expect(screen.getByRole('form', { name: 'Machine breakdown' })).toBeInTheDocument();
    });
  });
  describe('repair after a machine breakdown (US-PZ-09 AC3)', () => {
    const brokenDown = {
      status: 'BROKEN_DOWN',
      reason: 'The print head broke down',
      broke_down_at: '2026-12-15T09:00:00.000Z',
      expected_repair_at: '2026-12-16T09:00:00.000Z'
    } as const;

    it('shows that the printer is broken down instead of the Machine breakdown button', async () => {
      vi.mocked(fetchPrintQueue).mockResolvedValue([printJob()]);
      vi.mocked(fetchMachineState).mockResolvedValue(brokenDown);
      render(Page);

      expect(await screen.findByRole('region', { name: 'The printer is broken down' })).toHaveTextContent(
        'The print head broke down. Repair expected on 16 Dec 2026 at 10:00:00.'
      );
      expect(screen.queryByRole('button', { name: 'Machine breakdown' })).not.toBeInTheDocument();
    });

    it('shows the banner right after the breakdown was reported', async () => {
      vi.mocked(fetchPrintQueue).mockResolvedValue([printJob()]);
      vi.mocked(fetchMachineState).mockResolvedValueOnce({ status: 'WORKING' }).mockResolvedValue(brokenDown);
      vi.mocked(simulateMachineBreakdown).mockResolvedValue({ affected_order_ids: [] });
      render(Page);

      await fireEvent.click(await screen.findByRole('button', { name: 'Machine breakdown' }));
      await fireEvent.change(screen.getByRole('combobox', { name: 'Reason' }), { target: { value: 'The print head broke down' } });
      await fireEvent.input(screen.getByRole('spinbutton', { name: 'Expected repair time (hours)' }), { target: { value: '24' } });
      await fireEvent.click(screen.getByRole('button', { name: 'Report breakdown' }));

      expect(await screen.findByRole('button', { name: 'Confirm repair' })).toBeInTheDocument();
    });

    it('confirms the repair, removes the banner, keeps the new dates and says printing continues', async () => {
      vi.mocked(fetchPrintQueue).mockResolvedValue([printJob({ expected_ready_date: '2026-12-17T10:00:00.000Z' })]);
      vi.mocked(fetchMachineState).mockResolvedValueOnce(brokenDown).mockResolvedValue({ status: 'WORKING' });
      vi.mocked(confirmMachineRepair).mockResolvedValue({ status: 'WORKING' });
      render(Page);

      await fireEvent.click(await screen.findByRole('button', { name: 'Confirm repair' }));

      expect(confirmMachineRepair).toHaveBeenCalledTimes(1);
      expect(await screen.findByRole('status')).toHaveTextContent(/^Repair confirmed at \d{2}:\d{2}:\d{2}\. Printing continues\.$/);
      expect(screen.queryByRole('region', { name: 'The printer is broken down' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Machine breakdown' })).toBeInTheDocument();
      expect(screen.getByText('17 Dec 2026')).toBeInTheDocument();
    });

    it('shows why the repair was refused and the printer as it is now', async () => {
      const message = 'The printer is not broken down, so there is no repair to confirm';
      vi.mocked(fetchPrintQueue).mockResolvedValue([printJob()]);
      vi.mocked(fetchMachineState).mockResolvedValueOnce(brokenDown).mockResolvedValue({ status: 'WORKING' });
      vi.mocked(confirmMachineRepair).mockRejectedValue(new RefusedError(message));
      render(Page);

      await fireEvent.click(await screen.findByRole('button', { name: 'Confirm repair' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      await waitFor(() => expect(screen.queryByRole('region', { name: 'The printer is broken down' })).not.toBeInTheDocument());
    });

    it('keeps the banner and asks to check the API when the repair could not be sent', async () => {
      vi.mocked(fetchPrintQueue).mockResolvedValue([printJob()]);
      vi.mocked(fetchMachineState).mockResolvedValue(brokenDown);
      vi.mocked(confirmMachineRepair).mockRejectedValue(new TypeError('Failed to fetch'));
      render(Page);

      await fireEvent.click(await screen.findByRole('button', { name: 'Confirm repair' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'The repair could not be confirmed. Check that the PRINTZ API is running and try again.'
      );
      expect(screen.getByRole('button', { name: 'Confirm repair' })).toBeEnabled();
    });
  });

  it('US-PZ-06 AC1: shows the daily capacity it loaded from the API', async () => {
    vi.mocked(fetchPrintQueue).mockResolvedValue([]);
    vi.mocked(fetchCapacity).mockResolvedValue([
      { capacity_date: '2026-12-10', max_jobs_per_day: 50, planned_jobs: 1, updated_at: '2026-12-10T08:00:00.000Z' }
    ]);

    render(Page);

    const panel = screen.getByRole('region', { name: 'Daily capacity' });
    await waitFor(() => expect(panel).toHaveTextContent('49 free'));
  });

  it('US-PZ-06 AC1: saves the capacity of a day and loads the days again', async () => {
    vi.mocked(fetchPrintQueue).mockResolvedValue([]);
    vi.mocked(setCapacity).mockResolvedValue({
      capacity_date: '2026-12-24',
      max_jobs_per_day: 10,
      planned_jobs: 0,
      updated_at: '2026-12-10T08:00:00.000Z'
    });
    render(Page);
    await screen.findByText(/No print jobs yet/);
    vi.mocked(fetchCapacity).mockResolvedValue([
      { capacity_date: '2026-12-24', max_jobs_per_day: 10, planned_jobs: 0, updated_at: '2026-12-10T08:00:00.000Z' }
    ]);

    await fireEvent.input(screen.getByLabelText('Day'), { target: { value: '2026-12-24' } });
    await fireEvent.input(screen.getByRole('spinbutton', { name: 'Print jobs per day' }), { target: { value: '10' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Set capacity' }));

    expect(setCapacity).toHaveBeenCalledWith('2026-12-24', 10);
    expect(await screen.findByText('10 free')).toBeInTheDocument();
  });

  it('US-PZ-06 AC2: loads the daily capacity again on a live update, because a new job is planned on a day', async () => {
    vi.mocked(fetchPrintQueue).mockResolvedValue([]);
    render(Page);
    await screen.findByText(/No print jobs yet/);
    const loadsBefore = vi.mocked(fetchCapacity).mock.calls.length;

    live.sendUpdate();

    await waitFor(() => expect(vi.mocked(fetchCapacity).mock.calls.length).toBe(loadsBefore + 1));
  });
});

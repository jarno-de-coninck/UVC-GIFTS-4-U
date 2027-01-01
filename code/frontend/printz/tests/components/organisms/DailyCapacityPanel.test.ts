/**
 * Component tests for the DailyCapacityPanel organism (US-PZ-06 AC1 and AC2).
 *
 * @module tests/components/organisms/DailyCapacityPanel
 */
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import DailyCapacityPanel from '../../../src/lib/components/organisms/DailyCapacityPanel.svelte';
import type { DailyCapacity } from '../../../src/lib/types.js';

/** One day of the daily capacity, with the fields a test doesn't care about filled in. */
const day = (capacity_date: string, max_jobs_per_day: number, planned_jobs: number): DailyCapacity => ({
  capacity_date,
  max_jobs_per_day,
  planned_jobs,
  updated_at: '2026-12-10T08:00:00.000Z'
});

/** Renders the panel, with a send that succeeds unless a test gives its own. */
function renderPanel(days: DailyCapacity[] | null = [], send = vi.fn().mockResolvedValue(undefined)) {
  render(DailyCapacityPanel, { props: { days, send } });
  return { send };
}

/** Fills in the form and submits it. */
async function fill(date: string, max: string) {
  await fireEvent.input(screen.getByLabelText('Day'), { target: { value: date } });
  await fireEvent.input(screen.getByRole('spinbutton', { name: 'Print jobs per day' }), { target: { value: max } });
  await fireEvent.click(screen.getByRole('button', { name: 'Set capacity' }));
}

/** Tests for the DailyCapacityPanel organism. */
describe('DailyCapacityPanel', () => {
  it('is named by its heading', () => {
    renderPanel();

    expect(screen.getByRole('region', { name: 'Daily capacity' })).toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Set the daily capacity' })).toBeInTheDocument();
  });

  it('US-PZ-06 AC1: shows the planned jobs and the capacity of each day', () => {
    renderPanel([day('2026-12-10', 50, 12), day('2026-12-11', 30, 0)]);

    const rows = screen.getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getAllByRole('cell').map((cell) => cell.textContent?.trim())).toEqual([
      '10 Dec 2026',
      '12',
      '50',
      '38 free'
    ]);
    expect(rows[1]).toHaveTextContent('11 Dec 2026');
    expect(rows[1]).toHaveTextContent('30 free');
  });

  it('US-PZ-06 AC2: shows a day without room as full, also when its capacity was lowered below the planned jobs', () => {
    renderPanel([day('2026-12-10', 2, 2), day('2026-12-11', 1, 3), day('2026-12-12', 0, 0)]);

    expect(screen.getAllByText('Full')).toHaveLength(3);
  });

  it('says when no day has a capacity yet', () => {
    renderPanel([]);

    expect(screen.getByText(/No day has a capacity yet/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('says when the days are not loaded yet', () => {
    renderPanel(null);

    expect(screen.getByText(/not loaded yet/)).toBeInTheDocument();
  });

  it('US-PZ-06 AC1: sends the day and the capacity and confirms it', async () => {
    const { send } = renderPanel();

    await fill('2026-12-24', '10');

    expect(send).toHaveBeenCalledWith('2026-12-24', 10);
    expect(await screen.findByRole('status')).toHaveTextContent('Capacity of 24 Dec 2026 set to 10 print jobs.');
  });

  it('accepts a capacity of 0, so no new job is planned on that day', async () => {
    const { send } = renderPanel();

    await fill('2026-12-25', '0');

    expect(send).toHaveBeenCalledWith('2026-12-25', 0);
  });

  it('asks for a day before it sends', async () => {
    const { send } = renderPanel();

    await fill('', '10');

    expect(screen.getByRole('alert')).toHaveTextContent('Choose a day.');
    expect(send).not.toHaveBeenCalled();
  });

  it.each(['', '-1', '2.5'])('refuses the capacity "%s"', async (max) => {
    const { send } = renderPanel();

    await fill('2026-12-24', max);

    expect(screen.getByRole('alert')).toHaveTextContent('Enter a capacity of 0 or more whole print jobs.');
    expect(send).not.toHaveBeenCalled();
  });

  it('shows an error when the capacity could not be saved', async () => {
    renderPanel([], vi.fn().mockRejectedValue(new Error('down')));

    await fill('2026-12-24', '10');

    expect(await screen.findByRole('alert')).toHaveTextContent('The daily capacity could not be saved.');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

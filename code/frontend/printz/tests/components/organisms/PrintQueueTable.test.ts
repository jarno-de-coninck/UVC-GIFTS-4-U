/**
 * Component tests for the PrintQueueTable organism (US-PZ-08 AC1 and AC2, US-PZ-10 AC1 and AC3).
 *
 * @module tests/components/organisms/PrintQueueTable
 */
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import PrintQueueTable from '../../../src/lib/components/organisms/PrintQueueTable.svelte';
import { printJob } from '../../helpers/testData.js';

const SECOND_ID = 'bbbbbbbb-2222-4222-8222-222222222222';

/** The data rows, without the header row. */
const dataRows = () => screen.getAllByRole('row').slice(1);

/** Tests for the PrintQueueTable organism. */
describe('PrintQueueTable', () => {
  it('has the columns order, SKU, quantity, priority, status, expected ready and action', () => {
    render(PrintQueueTable, { props: { jobs: [printJob()] } });

    const headers = screen.getAllByRole('columnheader').map((header) => header.textContent);
    expect(headers).toEqual(['Order', 'SKU', 'Quantity', 'Priority', 'Status', 'Expected ready', 'Action']);
  });

  it('US-PZ-08 AC1: shows the order_id, SKU, quantity, priority, status and expected ready date of a job', () => {
    render(PrintQueueTable, { props: { jobs: [printJob()] } });

    const row = dataRows()[0]!;
    // A cell, because the action buttons also carry the order number for screen readers
    expect(within(row).getByRole('cell', { name: /^G4U-2026-000123/ })).toBeInTheDocument();
    expect(within(row).getByText('8e7d6c5b-4a39-4281-9f0e-1d2c3b4a5f6e')).toBeInTheDocument();
    expect(within(row).getByText('MUG-WHT-330ML-001')).toBeInTheDocument();
    expect(within(row).getByText('2')).toBeInTheDocument();
    expect(within(row).getByText('B2C')).toBeInTheDocument();
    expect(within(row).getByText('Queued')).toBeInTheDocument();
    expect(within(row).getByText('16 Dec 2026')).toBeInTheDocument();
  });

  it('US-PZ-08 AC1: keeps the queue order of the API, one row per job', () => {
    const jobs = [
      printJob({ print_job_id: SECOND_ID, order_number: 'G4U-2026-000200', is_priority: true }),
      printJob({ order_number: 'G4U-2026-000100' })
    ];

    render(PrintQueueTable, { props: { jobs } });

    const rows = dataRows();
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('G4U-2026-000200');
    expect(rows[1]).toHaveTextContent('G4U-2026-000100');
  });

  it('US-PZ-08 AC2: marks a B2B priority job with a "B2B" label', () => {
    render(PrintQueueTable, { props: { jobs: [printJob({ is_priority: true })] } });

    expect(within(dataRows()[0]!).getByText('B2B')).toBeInTheDocument();
  });

  it('lists every SKU of a job with several products, each with its quantity', () => {
    const items = [
      { order_item_id: 'c1', sku: 'MUG-WHT-330ML-001', quantity: 2, personalisation: { type: 'TEXT' as const, text: 'Hi' } },
      { order_item_id: 'c2', sku: 'TSH-BLK-M-001', quantity: 1, personalisation: { type: 'PHOTO' as const, asset_url: 'https://example.com/a.png' } }
    ];

    render(PrintQueueTable, { props: { jobs: [printJob({ items })] } });

    const row = dataRows()[0]!;
    expect(within(row).getByText('MUG-WHT-330ML-001')).toBeInTheDocument();
    expect(within(row).getByText('TSH-BLK-M-001')).toBeInTheDocument();
    expect(within(row).getByText('1')).toBeInTheDocument();
  });

  it('says when a job is a reprint', () => {
    render(PrintQueueTable, { props: { jobs: [printJob({ is_reprint: true })] } });

    expect(within(dataRows()[0]!).getByText('(reprint)')).toBeInTheDocument();
  });

  describe('actions', () => {
    /** The names of the buttons in the row of one job, without the order number for screen readers. */
    const buttonsFor = (job: ReturnType<typeof printJob>) => {
      render(PrintQueueTable, { props: { jobs: [job] } });
      return within(dataRows()[0]!)
        .queryAllByRole('button')
        .map((button) => button.textContent!.replace(job.order_number, '').trim());
    };

    it.each([
      ['WAITING_FOR_BLANKS', []],
      ['QUEUED', ['Start printing']],
      ['PRINTING', ['Mark printed', 'Print failed']],
      ['PRINTED', ['Ready to ship']],
      ['READY_TO_SHIP', []],
      ['FAILED', ['Print again']]
    ] as const)('shows the right buttons on a %s job', (status, buttons) => {
      expect(buttonsFor(printJob({ status }))).toEqual(buttons);
    });

    it('names every button after its order, for screen readers', () => {
      render(PrintQueueTable, { props: { jobs: [printJob({ status: 'PRINTING' })] } });

      expect(screen.getByRole('button', { name: 'Print failed G4U-2026-000123' })).toBeInTheDocument();
    });

    it.each([
      ['QUEUED', 'Start printing', 'onadvance'],
      ['PRINTING', 'Print failed', 'onfail'],
      ['FAILED', 'Print again', 'onprintagain']
    ] as const)('passes the %s job to %s', async (status, button, handler) => {
      const job = printJob({ status });
      const onclick = vi.fn();
      render(PrintQueueTable, { props: { jobs: [job], [handler]: onclick } });

      await fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${button}`) }));

      expect(onclick).toHaveBeenCalledWith(job);
    });

    it('disables every action while a request is on its way and says which job is saving', () => {
      const jobs = [printJob({ status: 'PRINTING' }), printJob({ print_job_id: SECOND_ID, order_number: 'G4U-2026-000200', status: 'FAILED' })];

      render(PrintQueueTable, { props: { jobs, busy: jobs[0]!.print_job_id } });

      for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled();
      expect(within(dataRows()[0]!).getByText('Saving...')).toBeInTheDocument();
      expect(within(dataRows()[1]!).getByText('Print again')).toBeInTheDocument();
    });
  });
});

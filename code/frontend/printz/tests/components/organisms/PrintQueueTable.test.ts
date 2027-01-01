/**
 * Component tests for the PrintQueueTable organism (US-PZ-08 AC1 and AC2).
 *
 * @module tests/components/organisms/PrintQueueTable
 */
import { render, screen, within } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import PrintQueueTable from '../../../src/lib/components/organisms/PrintQueueTable.svelte';
import { printJob } from '../../helpers/testData.js';

const SECOND_ID = 'bbbbbbbb-2222-4222-8222-222222222222';

/** The data rows, without the header row. */
const dataRows = () => screen.getAllByRole('row').slice(1);

/** Tests for the PrintQueueTable organism. */
describe('PrintQueueTable', () => {
  it('has the columns order, SKU, quantity, priority, status and expected ready', () => {
    render(PrintQueueTable, { props: { jobs: [printJob()] } });

    const headers = screen.getAllByRole('columnheader').map((header) => header.textContent);
    expect(headers).toEqual(['Order', 'SKU', 'Quantity', 'Priority', 'Status', 'Expected ready']);
  });

  it('US-PZ-08 AC1: shows the order_id, SKU, quantity, priority, status and expected ready date of a job', () => {
    render(PrintQueueTable, { props: { jobs: [printJob()] } });

    const row = dataRows()[0]!;
    expect(within(row).getByText('G4U-2026-000123')).toBeInTheDocument();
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
});

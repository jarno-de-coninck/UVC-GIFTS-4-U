/**
 * Component tests for the PartnerPerformanceTable organism. `fetchPartnerProblems` is mocked, so they don't need the API gateway.
 *
 * @module tests/components/organisms/PartnerPerformanceTable
 */
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import PartnerPerformanceTable from '../../../src/lib/components/organisms/PartnerPerformanceTable.svelte';
import { fetchPartnerProblems } from '../../../src/lib/api.js';
import type { PartnerPerformance } from '../../../src/lib/types.js';

vi.mock('../../../src/lib/api.js', () => ({ fetchPartnerProblems: vi.fn().mockResolvedValue([]) }));

const period = { from: '2026-09-28', to: '2026-12-19' };
const performance: PartnerPerformance[] = [
  { partner: 'WAREHOUSE', delays: 0, errors: 49 },
  { partner: 'PRINTZ', delays: 17, errors: 3 },
  { partner: 'DHL', delays: 4, errors: 7 },
  { partner: 'HK_EXPORT', delays: 1, errors: 0 }
];

/** Tests for US-CT-36: the delays and errors per company. */
describe('PartnerPerformanceTable', () => {
  it('AC2, AC3: shows the delays and the errors of every company, by its readable name', () => {
    render(PartnerPerformanceTable, { props: { performance, period } });

    const table = screen.getByRole('table', { name: 'Delays and errors per company' });
    const rows = within(table)
      .getAllByRole('row')
      .map((row) => Array.from(row.children, (cell) => cell.textContent?.trim()));
    expect(rows).toEqual([
      ['Company', 'Delays', 'Errors'],
      ['Warehouse', '0', '49'],
      ['PRINTZ', '17', '3'],
      ['DHL', '4', '7'],
      ['Hong Kong Novelty Goods', '1', '0']
    ]);
  });

  it('AC4: opens the delays and errors of the company the employee clicks, and gives the focus back after closing', async () => {
    render(PartnerPerformanceTable, { props: { performance, period } });
    const dhl = screen.getByRole('button', { name: 'DHL' });
    dhl.focus();

    await fireEvent.click(dhl);
    expect(screen.getByRole('dialog', { name: 'Delays and errors of DHL' })).toBeInTheDocument();
    expect(fetchPartnerProblems).toHaveBeenLastCalledWith('DHL', period);

    await fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(dhl).toHaveFocus();
  });

  it('does not load an open list again when the numbers update, so it stays still while the employee reads it', async () => {
    const { rerender } = render(PartnerPerformanceTable, { props: { performance, period } });
    await fireEvent.click(screen.getByRole('button', { name: 'DHL' }));
    vi.mocked(fetchPartnerProblems).mockClear();

    // Every load of the page gives a new period object with the same days
    await rerender({ performance: [...performance], period: { ...period } });

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(fetchPartnerProblems).not.toHaveBeenCalled();
  });
});

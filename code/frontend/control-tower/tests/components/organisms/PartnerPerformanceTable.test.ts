/**
 * Component tests for the PartnerPerformanceTable organism.
 *
 * @module tests/components/organisms/PartnerPerformanceTable
 */
import { render, screen, within } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import PartnerPerformanceTable from '../../../src/lib/components/organisms/PartnerPerformanceTable.svelte';

/** Tests for US-CT-36: the delays and errors per company. */
describe('PartnerPerformanceTable', () => {
  it('AC2, AC3: shows the delays and the errors of every company, by its readable name', () => {
    render(PartnerPerformanceTable, {
      props: {
        performance: [
          { partner: 'WAREHOUSE', delays: 0, errors: 49 },
          { partner: 'PRINTZ', delays: 17, errors: 3 },
          { partner: 'DHL', delays: 4, errors: 7 },
          { partner: 'HK_EXPORT', delays: 1, errors: 0 }
        ]
      }
    });

    const table = screen.getByRole('table', { name: 'Delays and errors per company' });
    const rows = within(table)
      .getAllByRole('row')
      .map((row) => Array.from(row.children, (cell) => cell.textContent));
    expect(rows).toEqual([
      ['Company', 'Delays', 'Errors'],
      ['Warehouse', '0', '49'],
      ['PRINTZ', '17', '3'],
      ['DHL', '4', '7'],
      ['Hong Kong Novelty Goods', '1', '0']
    ]);
  });
});

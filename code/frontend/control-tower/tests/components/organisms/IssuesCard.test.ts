/**
 * Component tests for the IssuesCard organism.
 *
 * @module tests/components/organisms/IssuesCard
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import IssuesCard from '../../../src/lib/components/organisms/IssuesCard.svelte';
import { orderException } from '../../helpers/testData.js';

/** Tests for US-CT-09 AC3: the open issues of an order on its detail page, with when they were reported. */
describe('IssuesCard', () => {
  it('shows every open issue as its label', () => {
    render(IssuesCard, { props: { exceptions: [orderException({ exception_type: 'LOST_PACKAGE' })] } });

    expect(screen.getByText('Lost package · DHL')).toBeInTheDocument();
  });

  it('AC3: shows when the issue was reported, in Dutch time', () => {
    render(IssuesCard, { props: { exceptions: [orderException({ created_at: '2026-11-29T09:00:00.000Z' })] } });

    expect(screen.getByText('29 Nov, 10:00')).toBeInTheDocument();
  });

  it('AC3: shows the time of every issue next to its own label, oldest first', () => {
    const exceptions = [
      orderException({ exception_id: '1', exception_type: 'PRINT_FAILED', created_at: '2026-11-29T09:00:00.000Z' }),
      orderException({ exception_id: '2', exception_type: 'MACHINE_BREAKDOWN', created_at: '2026-11-30T13:30:00.000Z' })
    ];

    render(IssuesCard, { props: { exceptions } });

    expect(screen.getAllByRole('listitem').map((item) => item.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      expect.stringMatching(/Print failed.*29 Nov, 10:00/),
      expect.stringMatching(/Print machine breakdown.*30 Nov, 14:30/)
    ]);
  });

  it('US-CT-19 AC3: shows the SKU and its expected restock date with an out-of-stock issue', () => {
    const outOfStock = orderException({ exception_type: 'OUT_OF_STOCK', sku: 'MUG-WHT-330ML-001', expected_restock_date: '2026-12-14T12:00:00.000Z' });

    render(IssuesCard, { props: { exceptions: [outOfStock] } });

    expect(screen.getByRole('listitem')).toHaveTextContent(/Out of stock · DHL\s*Restock of MUG-WHT-330ML-001 expected 14 Dec 2026/);
    expect(screen.getByText('14 Dec 2026')).toHaveAttribute('datetime', '2026-12-14T12:00:00.000Z');
  });

  it('US-CT-19 AC3: shows no restock line while no restock is expected', () => {
    render(IssuesCard, { props: { exceptions: [orderException({ exception_type: 'OUT_OF_STOCK', sku: 'MUG-WHT-330ML-001' })] } });

    expect(screen.queryByText(/Restock/)).not.toBeInTheDocument();
  });

  it('gives the full time to the browser and screen readers', () => {
    render(IssuesCard, { props: { exceptions: [orderException({ created_at: '2026-11-29T09:00:00.000Z' })] } });

    expect(screen.getByText('29 Nov, 10:00')).toHaveAttribute('datetime', '2026-11-29T09:00:00.000Z');
  });
});

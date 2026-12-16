/**
 * Component tests for the ExceptionBadge molecule.
 *
 * @module tests/components/molecules/ExceptionBadge
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import ExceptionBadge from '../../../src/lib/components/molecules/ExceptionBadge.svelte';
import { orderException } from '../../helpers/testData.js';

/** Tests for the ExceptionBadge molecule: an exception as a readable label with a warning icon. */
describe('ExceptionBadge', () => {
  it('shows the readable label of the exception type, not its code', () => {
    render(ExceptionBadge, { props: { exception: orderException({ exception_type: 'CUSTOMS_DELAY' }) } });

    expect(screen.getByText('Stuck in customs · DHL')).toBeInTheDocument();
    expect(screen.queryByText('CUSTOMS_DELAY')).not.toBeInTheDocument();
  });

  it('shows an error icon next to the label, so the exception never relies on colour alone', () => {
    const { container } = render(ExceptionBadge, { props: { exception: orderException() } });

    expect(container.querySelector('.material-icons')).toHaveTextContent('error');
  });

  it.each([
    ['WAREHOUSE', 'Out of stock · Warehouse'],
    ['PRINTZ', 'Out of stock · PRINTZ'],
    ['DHL', 'Out of stock · DHL'],
    ['HK_EXPORT', 'Out of stock · Hong Kong Novelty Goods']
  ] as const)('US-CT-10 AC4: shows partner %s by its name next to the label', (partner, label) => {
    render(ExceptionBadge, { props: { exception: orderException({ exception_type: 'OUT_OF_STOCK', responsible_partner: partner }) } });

    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it('US-CT-10 AC5: shows "Unknown" when the issue has no responsible partner, instead of leaving it empty', () => {
    render(ExceptionBadge, { props: { exception: orderException({ responsible_partner: null }) } });

    expect(screen.getByText('Lost package · Unknown')).toBeInTheDocument();
  });

  it('US-CT-45 AC5: lets a long label wrap, so the overview fits a 1366px screen', () => {
    render(ExceptionBadge, { props: { exception: orderException({ exception_type: 'VEHICLE_SHORTAGE' }) } });

    expect(screen.getByText('Carrier capacity shortage (vehicles) · DHL').parentElement).toHaveClass('whitespace-normal');
  });
});

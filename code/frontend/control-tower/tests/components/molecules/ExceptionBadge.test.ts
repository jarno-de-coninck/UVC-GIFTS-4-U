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

    expect(screen.getByText('Stuck in customs')).toBeInTheDocument();
    expect(screen.queryByText('CUSTOMS_DELAY')).not.toBeInTheDocument();
  });

  it('shows an error icon next to the label, so the exception never relies on colour alone', () => {
    const { container } = render(ExceptionBadge, { props: { exception: orderException() } });

    expect(container.querySelector('.material-icons')).toHaveTextContent('error');
  });

  it('US-CT-45 AC5: lets a long label wrap, so the overview fits a 1366px screen', () => {
    render(ExceptionBadge, { props: { exception: orderException({ exception_type: 'VEHICLE_SHORTAGE' }) } });

    expect(screen.getByText('Carrier capacity shortage (vehicles)').parentElement).toHaveClass('whitespace-normal');
  });
});

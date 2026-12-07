/**
 * Component tests for the StatusBadge molecule.
 *
 * @module tests/components/molecules/StatusBadge
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import StatusBadge from '../../../src/lib/components/molecules/StatusBadge.svelte';

/** Tests for the StatusBadge molecule: an order status as a readable label with an icon. */
describe('StatusBadge', () => {
  it('shows the readable label of the status, not its code', () => {
    render(StatusBadge, { props: { status: 'READY_TO_SHIP' } });

    expect(screen.getByText('Ready to ship')).toBeInTheDocument();
    expect(screen.queryByText('READY_TO_SHIP')).not.toBeInTheDocument();
  });

  it('shows an icon next to the label, so the status never relies on colour alone', () => {
    const { container } = render(StatusBadge, { props: { status: 'IN_TRANSIT' } });

    expect(container.querySelector('.material-icons')).toHaveTextContent('local_shipping');
  });
});

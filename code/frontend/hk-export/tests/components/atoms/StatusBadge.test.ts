/**
 * Component tests for the StatusBadge atom.
 *
 * @module tests/components/atoms/StatusBadge
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import StatusBadge from '../../../src/lib/components/atoms/StatusBadge.svelte';

/** Tests for the StatusBadge atom: a restock order status as a readable label. */
describe('StatusBadge', () => {
  it.each([
    ['CONFIRMED', 'Confirmed'],
    ['PARTIALLY_DISPATCHED', 'Partially dispatched'],
    ['DISPATCHED', 'Dispatched']
  ] as const)('shows %s as "%s", not as its code', (status, label) => {
    render(StatusBadge, { props: { status } });

    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.queryByText(status)).not.toBeInTheDocument();
  });
});

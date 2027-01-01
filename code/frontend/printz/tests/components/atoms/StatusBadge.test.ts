/**
 * Component tests for the StatusBadge atom.
 *
 * @module tests/components/atoms/StatusBadge
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import StatusBadge from '../../../src/lib/components/atoms/StatusBadge.svelte';

/** Tests for the StatusBadge atom: a print job status as a readable label. */
describe('StatusBadge', () => {
  it.each([
    ['WAITING_FOR_BLANKS', 'Waiting for blanks'],
    ['QUEUED', 'Queued'],
    ['PRINTING', 'Printing'],
    ['PRINTED', 'Printed'],
    ['READY_TO_SHIP', 'Ready to ship'],
    ['FAILED', 'Failed']
  ] as const)('shows %s as "%s", not as its code', (status, label) => {
    render(StatusBadge, { props: { status } });

    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.queryByText(status)).not.toBeInTheDocument();
  });
});

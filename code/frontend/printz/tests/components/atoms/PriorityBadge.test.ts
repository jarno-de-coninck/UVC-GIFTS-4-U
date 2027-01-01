/**
 * Component tests for the PriorityBadge atom (US-PZ-08 AC2).
 *
 * @module tests/components/atoms/PriorityBadge
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import PriorityBadge from '../../../src/lib/components/atoms/PriorityBadge.svelte';

/** Tests for the PriorityBadge atom: B2B or B2C, written out. */
describe('PriorityBadge', () => {
  it('US-PZ-08 AC2: marks a priority job with a "B2B" label', () => {
    render(PriorityBadge, { props: { isPriority: true } });

    expect(screen.getByText('B2B')).toBeInTheDocument();
  });

  it('shows "B2C" for a job without priority, and no B2B label', () => {
    render(PriorityBadge, { props: { isPriority: false } });

    expect(screen.getByText('B2C')).toBeInTheDocument();
    expect(screen.queryByText('B2B')).not.toBeInTheDocument();
  });
});

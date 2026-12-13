/**
 * Component tests for the StatusFilter molecule.
 *
 * @module tests/components/molecules/StatusFilter
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import StatusFilter from '../../../src/lib/components/molecules/StatusFilter.svelte';

/** Tests for the StatusFilter molecule: a select with every status an open order can have. */
describe('StatusFilter', () => {
  it('US-CT-13 AC1: offers "All statuses" and the six open statuses, not Delivered', () => {
    render(StatusFilter);

    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'All statuses',
      'Order received',
      'Stock reserved',
      'Sent to print',
      'Printing',
      'Ready to ship',
      'In transit'
    ]);
  });

  it('US-CT-13 AC1: starts with all statuses selected', () => {
    render(StatusFilter);

    expect(screen.getByLabelText('Status')).toHaveValue('');
  });
});

/**
 * Component test for the overview page, so `npm test` has a test to run from the first commit.
 *
 * @module tests/routes/page
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import Page from '../../src/routes/+page.svelte';

/** Tests for the overview page. */
describe('overview page', () => {
  it('shows the Orders heading', () => {
    render(Page);

    expect(screen.getByRole('heading', { name: 'Orders' })).toBeInTheDocument();
  });
});

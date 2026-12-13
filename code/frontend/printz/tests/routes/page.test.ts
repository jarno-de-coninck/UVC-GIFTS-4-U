/**
 * Component tests for the Print queue page.
 *
 * @module tests/routes/page
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import Page from '../../src/routes/+page.svelte';

/** Tests for the Print queue page. */
describe('print queue page', () => {
  it('US-PZ-07 AC1: shows the Print queue heading', () => {
    render(Page);

    expect(screen.getByRole('heading', { level: 1, name: 'Print queue' })).toBeInTheDocument();
  });

  it('shows an empty state while there are no print jobs', () => {
    render(Page);

    expect(screen.getByText(/No print jobs yet/)).toBeInTheDocument();
  });
});

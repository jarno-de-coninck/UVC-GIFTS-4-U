/**
 * Component tests for the Shipments page.
 *
 * @module tests/routes/page
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import Page from '../../src/routes/+page.svelte';

/** Tests for the Shipments page. */
describe('shipments page', () => {
  it('shows the Shipments heading', () => {
    render(Page);

    expect(screen.getByRole('heading', { level: 1, name: 'Shipments' })).toBeInTheDocument();
  });
});

/**
 * Tests for the header around every page.
 *
 * @module tests/components/organisms/AppHeader
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import AppHeader from '../../../src/lib/components/organisms/AppHeader.svelte';

/** Tests for the brand and the navigation. */
describe('AppHeader', () => {
  it('shows the DHL brand', () => {
    render(AppHeader);

    expect(screen.getByText('GIFTS-4-U')).toBeInTheDocument();
    expect(screen.getByText('DHL')).toBeInTheDocument();
  });

  it('marks Shipments as the current page in the navigation', () => {
    render(AppHeader);

    expect(screen.getByRole('navigation', { name: 'Primary' })).toHaveTextContent('Shipments');
    expect(screen.getByText('Shipments')).toHaveAttribute('aria-current', 'page');
  });
});

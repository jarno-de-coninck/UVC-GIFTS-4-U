/**
 * Component test for the overview page.
 *
 * `fetchOrders` is mocked, so the test doesn't need the API gateway.
 *
 * @module tests/routes/page
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import Page from '../../src/routes/+page.svelte';

// vi.mock runs before the imports, so the test data is imported inside it
vi.mock('../../src/lib/api.js', async () => {
  const { order } = await import('../helpers/testData.js');
  return { fetchOrders: vi.fn().mockResolvedValue([order()]), subscribeToOrders: vi.fn(() => () => {}) };
});

/** Tests for the overview page. */
describe('overview page', () => {
  it('shows the Orders heading', () => {
    render(Page);

    expect(screen.getByRole('heading', { name: 'Orders' })).toBeInTheDocument();
  });

  it('shows the orders it loaded from the API', async () => {
    render(Page);

    expect(await screen.findByText('G4U-2026-000123')).toBeInTheDocument();
  });
});

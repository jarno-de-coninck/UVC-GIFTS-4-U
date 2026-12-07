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

vi.mock('../../src/lib/api.js', () => ({
  fetchOrders: vi.fn().mockResolvedValue([{ order_id: 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21', order_number: 'G4U-2026-000123' }])
}));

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

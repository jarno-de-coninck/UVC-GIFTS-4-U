/**
 * Component tests for the Restock orders page.
 *
 * `fetchRestockOrders` is mocked, so the tests don't need the API gateway.
 *
 * @module tests/routes/page
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import Page from '../../src/routes/+page.svelte';
import { fetchRestockOrders } from '../../src/lib/api/hkApi.js';
import { restockOrder } from '../helpers/testData.js';

vi.mock('../../src/lib/api/hkApi.js', () => ({ fetchRestockOrders: vi.fn() }));

/** Tests for the Restock orders page. */
describe('restock orders page', () => {
  it('shows the Restock orders heading', () => {
    vi.mocked(fetchRestockOrders).mockResolvedValue([]);

    render(Page);

    expect(screen.getByRole('heading', { level: 1, name: 'Restock orders' })).toBeInTheDocument();
  });

  it('US-HK-06 AC1: shows the restock orders it loaded from the API in a table', async () => {
    vi.mocked(fetchRestockOrders).mockResolvedValue([restockOrder()]);

    render(Page);

    expect(await screen.findByRole('table')).toHaveTextContent('aaaaaaaa-1111-4111-8111-111111111111');
  });

  it('shows an empty state when there are no restock orders', async () => {
    vi.mocked(fetchRestockOrders).mockResolvedValue([]);

    render(Page);

    expect(await screen.findByText(/No restock orders yet/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows an error message when the API cannot be reached', async () => {
    vi.mocked(fetchRestockOrders).mockRejectedValue(new TypeError('Failed to fetch'));

    render(Page);

    expect(await screen.findByRole('alert')).toHaveTextContent('The restock orders could not be loaded');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});

/**
 * Tests for the product details page: stock status and expected delivery time.
 *
 * @module tests/routes/product-page
 */
import { render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Product } from '../../src/lib/api';

vi.mock('$app/state', () => ({ page: { params: { sku: 'MUG-001' } } }));
vi.mock('../../src/lib/api', () => ({ fetchProduct: vi.fn() }));

import { fetchProduct } from '../../src/lib/api';
import Page from '../../src/routes/products/[sku]/+page.svelte';

const mug: Product = {
  sku: 'MUG-001',
  name: 'Mug',
  description: 'A ceramic mug.',
  unit_price: 12.95,
  stock_level: 200,
  in_stock: true,
  expected_delivery_days: 6
};

beforeEach(() => {
  vi.mocked(fetchProduct).mockReset();
});

describe('product details page', () => {
  it('loads the product of the SKU in the URL', async () => {
    vi.mocked(fetchProduct).mockResolvedValue(mug);

    render(Page);
    await screen.findByRole('heading', { name: 'Mug' });

    expect(fetchProduct).toHaveBeenCalledWith('MUG-001');
  });

  it('shows the stock status and the standard delivery time of 6 days when in stock', async () => {
    vi.mocked(fetchProduct).mockResolvedValue(mug);

    render(Page);

    expect(await screen.findByText('In stock')).toBeInTheDocument();
    expect(screen.getByText('Expected delivery in 6 days')).toBeInTheDocument();
    expect(screen.getByText(/12\.95/)).toBeInTheDocument();
  });

  it('shows a delivery time longer than 6 days when out of stock', async () => {
    vi.mocked(fetchProduct).mockResolvedValue({ ...mug, in_stock: false, stock_level: 0, expected_delivery_days: 20 });

    render(Page);

    expect(await screen.findByText('Out of stock')).toBeInTheDocument();
    expect(screen.getByText('Expected delivery in 20 days')).toBeInTheDocument();
  });

  it('says so when the product does not exist', async () => {
    vi.mocked(fetchProduct).mockResolvedValue(null);

    render(Page);

    expect(await screen.findByRole('status')).toHaveTextContent('This product does not exist.');
  });

  it('shows an error message when the product cannot be loaded', async () => {
    vi.mocked(fetchProduct).mockRejectedValue(new Error('Could not load the product (500)'));

    render(Page);

    expect(await screen.findByRole('alert')).toHaveTextContent('The product could not be loaded');
  });
});

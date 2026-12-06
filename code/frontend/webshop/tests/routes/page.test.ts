/**
 * Tests for the catalogue page: loading, error, empty and search states.
 *
 * @module tests/routes/page
 */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Product } from '../../src/lib/api';

vi.mock('../../src/lib/api', () => ({ fetchProducts: vi.fn() }));

import { fetchProducts } from '../../src/lib/api';
import Page from '../../src/routes/+page.svelte';

const mug: Product = {
  sku: 'MUG-001',
  name: 'Mug',
  description: 'A ceramic mug.',
  unit_price: 12.95,
  stock_level: 200,
  in_stock: true,
  expected_delivery_days: 6
};
const phoneCover: Product = {
  sku: 'PHC-001',
  name: 'Phone cover',
  description: 'A phone cover.',
  unit_price: 14.95,
  stock_level: 0,
  in_stock: false,
  expected_delivery_days: 20
};

beforeEach(() => {
  vi.mocked(fetchProducts).mockReset();
});

describe('catalogue page', () => {
  it('shows a loading message while the products load', () => {
    vi.mocked(fetchProducts).mockReturnValue(new Promise(() => {}));

    render(Page);

    expect(screen.getByRole('status')).toHaveTextContent('Loading products');
  });

  it('shows every product with its price and stock status', async () => {
    vi.mocked(fetchProducts).mockResolvedValue([mug, phoneCover]);

    render(Page);

    expect(await screen.findByRole('link', { name: 'Mug' })).toHaveAttribute('href', '/products/MUG-001');
    expect(screen.getByRole('link', { name: 'Phone cover' })).toBeInTheDocument();
    expect(screen.getByText(/12\.95/)).toBeInTheDocument();
    expect(screen.getByText('In stock')).toBeInTheDocument();
    expect(screen.getByText('Out of stock')).toBeInTheDocument();
  });

  it('shows an error message when the products cannot be loaded', async () => {
    vi.mocked(fetchProducts).mockRejectedValue(new Error('Could not load the products (502)'));

    render(Page);

    expect(await screen.findByRole('alert')).toHaveTextContent('The products could not be loaded');
  });

  it('filters the products with the search field', async () => {
    vi.mocked(fetchProducts).mockResolvedValue([mug, phoneCover]);
    render(Page);
    await screen.findByRole('link', { name: 'Mug' });

    await fireEvent.input(screen.getByRole('searchbox'), { target: { value: 'phone' } });

    expect(screen.queryByRole('link', { name: 'Mug' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Phone cover' })).toBeInTheDocument();
  });

  it('shows a message when no product matches the search', async () => {
    vi.mocked(fetchProducts).mockResolvedValue([mug]);
    render(Page);
    await screen.findByRole('link', { name: 'Mug' });

    await fireEvent.input(screen.getByRole('searchbox'), { target: { value: 'zzz' } });

    expect(screen.getByRole('status')).toHaveTextContent('No products match');
  });
});

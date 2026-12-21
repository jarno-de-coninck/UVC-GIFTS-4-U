import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import ProductDetail from '../../../src/lib/components/organisms/ProductDetail.svelte';
import { mug } from '../../fixtures.js';

describe('ProductDetail', () => {
  it('shows name, price and description', () => {
    render(ProductDetail, { product: mug });

    expect(screen.getByRole('heading', { level: 1, name: 'Photo mug' })).toBeInTheDocument();
    expect(screen.getByText('€14.95')).toBeInTheDocument();
    expect(screen.getByText('A ceramic mug with your own photo or text.')).toBeInTheDocument();
  });

  it('shows "In stock" and a delivery time of 6 days for a product with stock (US-WS-02 AC1)', () => {
    render(ProductDetail, { product: mug });

    expect(screen.getByText('In stock')).toBeInTheDocument();
    expect(screen.getByText('Delivered in 6 days')).toBeInTheDocument();
  });

  it('does not show "In stock" for a product without stock', () => {
    render(ProductDetail, { product: { ...mug, stock_level: 0, in_stock: false, expected_delivery_days: 14 } });

    expect(screen.queryByText('In stock')).not.toBeInTheDocument();
    expect(screen.queryByText(/Delivered in/)).not.toBeInTheDocument();
  });
});

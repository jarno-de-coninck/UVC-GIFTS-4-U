import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import StockBadge from '../../../src/lib/components/atoms/StockBadge.svelte';

describe('StockBadge', () => {
  it('says "In stock" for a product with stock', () => {
    render(StockBadge, { inStock: true });

    expect(screen.getByText('In stock')).toBeInTheDocument();
  });

  it('says "Out of stock" for a product without stock', () => {
    render(StockBadge, { inStock: false });

    expect(screen.getByText('Out of stock')).toBeInTheDocument();
  });
});

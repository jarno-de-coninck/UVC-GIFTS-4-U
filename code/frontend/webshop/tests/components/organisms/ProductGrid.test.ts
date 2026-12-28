import { render, screen, within } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import ProductGrid from '../../../src/lib/components/organisms/ProductGrid.svelte';
import { catalogue } from '../../fixtures.js';

describe('ProductGrid', () => {
  it('shows an empty message when there are no products', () => {
    render(ProductGrid, { products: [] });

    expect(screen.getByText('No gifts to show yet.')).toBeInTheDocument();
  });

  it('shows a card for each of the six products with name and price (WS-FR001)', () => {
    render(ProductGrid, { products: catalogue });

    expect(screen.getAllByRole('article')).toHaveLength(6);
    for (const name of ['Cushion', 'Duvet cover', 'Photo mug', 'Phone cover', 'Stuffed animal', 'Custom T-shirt']) {
      expect(screen.getByRole('heading', { name })).toBeInTheDocument();
    }
    expect(screen.getByText('€14.95')).toBeInTheDocument();
    expect(screen.getByText('€49.95')).toBeInTheDocument();
  });

  it('links each card to the page of its product', () => {
    render(ProductGrid, { products: catalogue });

    const mugCard = screen.getAllByRole('article').find((card) => card.dataset.sku === 'MUG-WHT-330ML-001')!;

    expect(within(mugCard).getByRole('link', { name: 'View Photo mug' })).toHaveAttribute(
      'href',
      '/products/MUG-WHT-330ML-001'
    );
  });
});

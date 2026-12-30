import { render, screen, within } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import ProductGrid from '../../../src/lib/components/organisms/ProductGrid.svelte';
import { catalogue, mug } from '../../fixtures.js';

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

  it('shows the stock status on every card (US-WS-02 AC3)', () => {
    const products = catalogue.map((product) =>
      product.name === 'Phone cover' ? { ...product, stock_level: 0, in_stock: false, expected_delivery_days: 14 } : product
    );

    render(ProductGrid, { products });

    for (const card of screen.getAllByRole('article')) {
      const status = card.dataset.sku === 'PHC-BLK-IP15-001' ? 'Out of stock' : 'In stock';
      expect(within(card).getByText(status)).toBeInTheDocument();
    }
  });

  it('shows a product as in stock when only another colour or size is in stock', () => {
    const whiteMug = { ...mug, stock_level: 0, in_stock: false, expected_delivery_days: 14 };

    render(ProductGrid, { products: [whiteMug], catalogue: [whiteMug, { ...mug, sku: 'MUG-BLK-330ML-001' }] });

    expect(screen.getByText('In stock')).toBeInTheDocument();
  });

  it('shows a product as out of stock when none of its colours and sizes is in stock', () => {
    const whiteMug = { ...mug, stock_level: 0, in_stock: false, expected_delivery_days: 14 };
    const blackMug = { ...whiteMug, sku: 'MUG-BLK-330ML-001' };

    render(ProductGrid, { products: [whiteMug], catalogue: [whiteMug, blackMug] });

    expect(screen.getByText('Out of stock')).toBeInTheDocument();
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

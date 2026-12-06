/**
 * Tests for the StockStatus component (US-WS-02: stock status and expected delivery time).
 *
 * @module tests/components/StockStatus
 */
import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import StockStatus from '../../src/lib/components/StockStatus.svelte';
import type { Product } from '../../src/lib/api';

const product = (overrides: Partial<Product> = {}): Product => ({
  sku: 'MUG-001',
  name: 'Mug',
  description: 'A ceramic mug.',
  unit_price: 12.95,
  stock_level: 200,
  in_stock: true,
  expected_delivery_days: 6,
  ...overrides
});

describe('StockStatus', () => {
  it('shows "In stock" for a product that is in stock', () => {
    render(StockStatus, { product: product() });

    expect(screen.getByText('In stock')).toBeInTheDocument();
    expect(screen.queryByText('Out of stock')).not.toBeInTheDocument();
  });

  it('shows "Out of stock" for a product that is out of stock', () => {
    render(StockStatus, { product: product({ in_stock: false, stock_level: 0, expected_delivery_days: 20 }) });

    expect(screen.getByText('Out of stock')).toBeInTheDocument();
    expect(screen.queryByText('In stock')).not.toBeInTheDocument();
  });

  it('does not show the delivery time by default', () => {
    render(StockStatus, { product: product() });

    expect(screen.queryByText(/Expected delivery/)).not.toBeInTheDocument();
  });

  it('shows the standard delivery time of 6 days when in stock', () => {
    render(StockStatus, { product: product(), showDelivery: true });

    expect(screen.getByText('Expected delivery in 6 days')).toBeInTheDocument();
  });

  it('shows a delivery time longer than 6 days when out of stock', () => {
    render(StockStatus, {
      product: product({ in_stock: false, stock_level: 0, expected_delivery_days: 20 }),
      showDelivery: true
    });

    expect(screen.getByText('Expected delivery in 20 days')).toBeInTheDocument();
  });
});

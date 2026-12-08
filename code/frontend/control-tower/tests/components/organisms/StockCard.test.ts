/**
 * Component tests for the "Warehouse stock" card of the overview.
 *
 * @module tests/components/organisms/StockCard
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import StockCard from '../../../src/lib/components/organisms/StockCard.svelte';
import { stockItem } from '../../helpers/testData.js';

/** Tests for US-CT-22: the overview shows the stock per SKU. */
describe('StockCard', () => {
  it('AC1: shows one row per SKU with its product name and current stock', () => {
    const stock = [
      stockItem({ sku: 'MUG-WHT-330ML-001', product_name: 'Mug', current_stock: 48 }),
      stockItem({ sku: 'TSH-WHT-M-001', product_name: 'T-shirt', current_stock: 540 })
    ];

    render(StockCard, { props: { stock } });

    expect(screen.getByRole('heading', { name: 'Warehouse stock' })).toBeInTheDocument();
    expect(screen.getByText('MUG-WHT-330ML-001')).toBeInTheDocument();
    expect(screen.getByText('48')).toBeInTheDocument();
    expect(screen.getByText('T-shirt')).toBeInTheDocument();
    expect(screen.getByText('540')).toBeInTheDocument();
  });

  it('shows a message when no stock levels were received yet', () => {
    render(StockCard, { props: { stock: [] } });

    expect(screen.getByText('No stock levels received yet')).toBeInTheDocument();
  });
});

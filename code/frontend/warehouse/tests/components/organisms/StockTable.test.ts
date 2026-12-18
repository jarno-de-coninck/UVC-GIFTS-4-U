import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import StockTable from '../../../src/lib/components/organisms/StockTable.svelte';

describe('StockTable', () => {
  it('shows empty message when there are no stock items', () => {
    render(StockTable, { items: [] });

    expect(screen.getByText('No stock items loaded yet.')).toBeInTheDocument();
  });

  it('renders stock rows using the API fields and status badges', () => {
    render(StockTable, {
      items: [
        {
          sku: 'TSH-WHT-M-001',
          product_name: 'White T-Shirt',
          quantity_on_hand: 100,
          quantity_reserved: 10,
          quantity_available: 90,
          reorder_point: 30,
          is_below_reorder_point: false
        },
        {
          sku: 'MUG-WHT-330ML-001',
          product_name: 'Ceramic Mug',
          quantity_on_hand: 25,
          quantity_reserved: 10,
          quantity_available: 15,
          reorder_point: 20,
          is_below_reorder_point: true
        },
        {
          sku: 'DUV-WHT-140X200-001',
          product_name: 'Duvet Cover',
          quantity_on_hand: 5,
          quantity_reserved: 5,
          quantity_available: 0,
          reorder_point: 10,
          is_below_reorder_point: true
        }
      ]
    });

    expect(screen.getByText('TSH-WHT-M-001')).toBeInTheDocument();
    expect(screen.getByText('90')).toBeInTheDocument();
    expect(screen.getByText('In stock', { selector: '.badge' })).toBeInTheDocument();
    expect(screen.getByText('Low stock', { selector: '.badge' })).toBeInTheDocument();
    expect(screen.getByText('Out of stock', { selector: '.badge' })).toBeInTheDocument();
  });
});

import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import StockTable from '../../../src/lib/components/organisms/StockTable.svelte';

describe('StockTable', () => {
  it('shows empty message when there are no stock items', () => {
    render(StockTable, { items: [] });

    expect(screen.getByText('No stock items loaded yet.')).toBeInTheDocument();
  });

  it('renders stock rows with calculated availability and status badges', () => {
    render(StockTable, {
      items: [
        { sku: 'TSH-001', name: 'White T-Shirt', quantity: 100, reserved: 10, reorderPoint: 30 },
        { sku: 'MUG-001', name: 'Ceramic Mug', quantity: 25, reserved: 10, reorderPoint: 20 },
        { sku: 'DUV-001', name: 'Duvet Cover', quantity: 5, reserved: 5, reorderPoint: 10 }
      ]
    });

    expect(screen.getByText('TSH-001')).toBeInTheDocument();
    expect(screen.getByText('90')).toBeInTheDocument();
    expect(screen.getByText('In stock', { selector: '.badge' })).toBeInTheDocument();
    expect(screen.getByText('Low stock', { selector: '.badge' })).toBeInTheDocument();
    expect(screen.getByText('Out of stock', { selector: '.badge' })).toBeInTheDocument();
  });
});

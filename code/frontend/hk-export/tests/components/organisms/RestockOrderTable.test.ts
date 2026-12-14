/**
 * Component tests for the RestockOrderTable organism (US-HK-06 AC1).
 *
 * @module tests/components/organisms/RestockOrderTable
 */
import { render, screen, within } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import RestockOrderTable from '../../../src/lib/components/organisms/RestockOrderTable.svelte';
import { restockOrder } from '../../helpers/testData.js';

/** Tests for the RestockOrderTable organism. */
describe('RestockOrderTable', () => {
  it('has the columns restock order, SKU, quantity, status and expected delivery', () => {
    render(RestockOrderTable, { props: { orders: [restockOrder()] } });

    const headers = screen.getAllByRole('columnheader').map((header) => header.textContent);
    expect(headers).toEqual(['Restock order', 'SKU', 'Quantity', 'Status', 'Expected delivery']);
  });

  it('shows the restock_order_id, SKU, quantity, status and expected delivery date of an order', () => {
    render(RestockOrderTable, { props: { orders: [restockOrder()] } });

    const row = screen.getAllByRole('row')[1]!;
    expect(within(row).getByText('aaaaaaaa-1111-4111-8111-111111111111')).toBeInTheDocument();
    expect(within(row).getByText('MUG-WHT-330ML-001')).toBeInTheDocument();
    expect(within(row).getByText('50')).toBeInTheDocument();
    expect(within(row).getByText('Confirmed')).toBeInTheDocument();
    expect(within(row).getByText('16 Dec 2026')).toBeInTheDocument();
  });

  it('shows one row per restock order', () => {
    const orders = [
      restockOrder(),
      restockOrder({ restock_order_id: 'bbbbbbbb-2222-4222-8222-222222222222', status: 'DISPATCHED' })
    ];

    render(RestockOrderTable, { props: { orders } });

    // The header row plus one row per order
    expect(screen.getAllByRole('row')).toHaveLength(3);
  });
});

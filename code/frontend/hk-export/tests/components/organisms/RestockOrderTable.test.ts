/**
 * Component tests for the RestockOrderTable organism (US-HK-06 AC1 and AC3, US-HK-07 AC1).
 *
 * @module tests/components/organisms/RestockOrderTable
 */
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import RestockOrderTable from '../../../src/lib/components/organisms/RestockOrderTable.svelte';
import { restockOrder } from '../../helpers/testData.js';

const FIRST_ID = 'aaaaaaaa-1111-4111-8111-111111111111';
const SECOND_ID = 'bbbbbbbb-2222-4222-8222-222222222222';

/** Tests for the RestockOrderTable organism. */
describe('RestockOrderTable', () => {
  it('has the columns restock order, SKU, quantity, status, expected delivery and action', () => {
    render(RestockOrderTable, { props: { orders: [restockOrder()] } });

    const headers = screen.getAllByRole('columnheader').map((header) => header.textContent);
    expect(headers).toEqual(['Restock order', 'SKU', 'Quantity', 'Status', 'Expected delivery', 'Action']);
  });

  it('shows the restock_order_id, SKU, quantity, status and expected delivery date of an order', () => {
    render(RestockOrderTable, { props: { orders: [restockOrder()] } });

    const row = screen.getAllByRole('row')[1]!;
    expect(within(row).getByText('aaaaaaaa-1111-4111-8111-111111111111')).toBeInTheDocument();
    // A cell, because the Dispatch button also carries the SKU for screen readers
    expect(within(row).getByRole('cell', { name: 'MUG-WHT-330ML-001' })).toBeInTheDocument();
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

  describe('Dispatch button (US-HK-06 AC3)', () => {
    it.each(['CONFIRMED', 'PARTIALLY_DISPATCHED'] as const)('shows a Dispatch button on a %s order', (status) => {
      render(RestockOrderTable, { props: { orders: [restockOrder({ status })] } });

      expect(screen.getByRole('button', { name: /^Dispatch MUG/ })).toBeEnabled();
    });

    it('shows no Dispatch button on a DISPATCHED order', () => {
      render(RestockOrderTable, { props: { orders: [restockOrder({ status: 'DISPATCHED' })] } });

      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });

    it('names the button after the SKU for screen readers, not after the long restock order id', () => {
      render(RestockOrderTable, { props: { orders: [restockOrder()] } });

      expect(screen.getAllByRole('button')[0]).toHaveAccessibleName('Dispatch MUG-WHT-330ML-001');
    });

    it('passes the order of the clicked row to ondispatch', async () => {
      const second = restockOrder({ restock_order_id: SECOND_ID, sku: 'TSH-WHT-S-001' });
      const ondispatch = vi.fn();
      render(RestockOrderTable, { props: { orders: [restockOrder(), second], ondispatch } });

      await fireEvent.click(screen.getByRole('button', { name: 'Dispatch TSH-WHT-S-001' }));

      expect(ondispatch).toHaveBeenCalledWith(second);
    });

    it('disables every Dispatch button while an order is being dispatched, and says so to screen readers too', () => {
      const orders = [restockOrder(), restockOrder({ restock_order_id: SECOND_ID })];

      render(RestockOrderTable, { props: { orders, dispatching: FIRST_ID } });

      const buttons = screen.getAllByRole('button', { name: /^Dispatch(ing\.\.\.)? MUG/ });
      expect(buttons).toHaveLength(2);
      for (const button of buttons) expect(button).toBeDisabled();
      expect(buttons[0]).toHaveAccessibleName('Dispatching... MUG-WHT-330ML-001');
    });
  });

  describe('Dispatch delay button (US-HK-07 AC1)', () => {
    it.each(['CONFIRMED', 'PARTIALLY_DISPATCHED'] as const)('shows a Dispatch delay button on a %s order', (status) => {
      render(RestockOrderTable, { props: { orders: [restockOrder({ status })] } });

      expect(screen.getByRole('button', { name: 'Dispatch delay MUG-WHT-330ML-001' })).toBeEnabled();
    });

    it('shows no Dispatch delay button on a DISPATCHED order', () => {
      render(RestockOrderTable, { props: { orders: [restockOrder({ status: 'DISPATCHED' })] } });

      expect(screen.queryByRole('button', { name: /Dispatch delay/ })).not.toBeInTheDocument();
    });

    it('passes the order of the clicked row to ondelay', async () => {
      const second = restockOrder({ restock_order_id: SECOND_ID, sku: 'TSH-WHT-S-001' });
      const ondelay = vi.fn();
      render(RestockOrderTable, { props: { orders: [restockOrder(), second], ondelay } });

      await fireEvent.click(screen.getByRole('button', { name: 'Dispatch delay TSH-WHT-S-001' }));

      expect(ondelay).toHaveBeenCalledWith(second);
    });
  });
});

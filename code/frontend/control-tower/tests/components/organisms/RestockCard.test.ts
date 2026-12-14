/**
 * Component tests for the "Restock orders, Hong Kong" card of the overview.
 *
 * @module tests/components/organisms/RestockCard
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import RestockCard from '../../../src/lib/components/organisms/RestockCard.svelte';
import { restockOverview, stockItem } from '../../helpers/testData.js';

/** Tests for US-CT-24: the overview shows the open restock orders at Hong Kong Novelty Goods. */
describe('RestockCard', () => {
  it('AC6: shows every open restock order with its SKU, quantity, status and expected delivery date', () => {
    const restocks = [
      restockOverview({ restock_order_id: '1', sku: 'MUG-WHT-330ML-001', quantity_ordered: 500, status: 'CONFIRMED' }),
      restockOverview({
        restock_order_id: '2',
        sku: 'TSH-WHT-M-001',
        quantity_ordered: 200,
        status: 'IN_TRANSIT',
        expected_delivery_date: '2026-12-14T12:00:00.000Z'
      })
    ];
    const stock = [stockItem({ sku: 'MUG-WHT-330ML-001', product_name: 'Mug' }), stockItem({ sku: 'TSH-WHT-M-001', product_name: 'T-shirt' })];

    render(RestockCard, { props: { restocks, stock } });

    expect(screen.getByRole('heading', { name: 'Restock orders, Hong Kong' })).toBeInTheDocument();
    for (const text of ['Mug ×500', 'MUG-WHT-330ML-001', 'Confirmed', 'Expected delivery 10 Dec']) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    for (const text of ['T-shirt ×200', 'TSH-WHT-M-001', 'In transit', 'Expected delivery 14 Dec']) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
  });

  it('AC3: shows the reason of a delay next to the status, with the new expected delivery date', () => {
    const restocks = [
      restockOverview({ status: 'IN_TRANSIT', delay_reason: 'Stuck in customs', expected_delivery_date: '2026-12-17T12:00:00.000Z' })
    ];

    render(RestockCard, { props: { restocks, stock: [] } });

    expect(screen.getByText('Stuck in customs')).toBeInTheDocument();
    expect(screen.getByText('New expected delivery 17 Dec')).toBeInTheDocument();
    // The delay is never cleared, so the status must stay visible to show the restock order is on its way
    expect(screen.getByText('In transit')).toBeInTheDocument();
  });

  it('lets a long delay reason wrap, so it stays inside the card', () => {
    const reason = 'Container held for inspection at Port of Rotterdam';

    render(RestockCard, { props: { restocks: [restockOverview({ delay_reason: reason })], stock: [] } });

    expect(screen.getByText(reason).parentElement).toHaveClass('whitespace-normal');
  });

  it('says there is no expected delivery yet for a restock order Hong Kong has not confirmed', () => {
    render(RestockCard, { props: { restocks: [restockOverview({ status: 'ORDERED', expected_delivery_date: null })], stock: [] } });

    expect(screen.getByText('Ordered')).toBeInTheDocument();
    expect(screen.getByText('No expected delivery yet')).toBeInTheDocument();
  });

  it('shows the SKU as the name when no stock level of it has arrived yet', () => {
    render(RestockCard, { props: { restocks: [restockOverview({ sku: 'CAP-BLK-001', quantity_ordered: 50 })], stock: [] } });

    expect(screen.getByText('CAP-BLK-001 ×50')).toBeInTheDocument();
  });

  it('says so when there are no open restock orders', () => {
    render(RestockCard, { props: { restocks: [], stock: [] } });

    expect(screen.getByText('No open restock orders')).toBeInTheDocument();
  });
});

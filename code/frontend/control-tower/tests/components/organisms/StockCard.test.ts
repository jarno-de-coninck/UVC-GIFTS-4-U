/**
 * Component tests for the "Warehouse stock" card of the overview.
 *
 * `requestAction` is mocked, so the tests don't need the API gateway.
 *
 * @module tests/components/organisms/StockCard
 */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import StockCard from '../../../src/lib/components/organisms/StockCard.svelte';
import { requestAction } from '../../../src/lib/api.js';
import { stockItem } from '../../helpers/testData.js';

vi.mock('../../../src/lib/api.js', () => ({ requestAction: vi.fn() }));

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
    // The stock level comes first, before the reorder point of AC2
    expect(screen.getByText(/^48 \//)).toBeInTheDocument();
    expect(screen.getByText('T-shirt')).toBeInTheDocument();
    expect(screen.getByText(/^540 \//)).toBeInTheDocument();
  });

  it('AC2: shows the reorder point of every SKU next to its stock', () => {
    const stock = [
      stockItem({ sku: 'MUG-WHT-330ML-001', current_stock: 48, reorder_point: 20 }),
      stockItem({ sku: 'TSH-WHT-M-001', current_stock: 540, reorder_point: 150 })
    ];

    render(StockCard, { props: { stock } });

    expect(screen.getByText('48 / 20')).toBeInTheDocument();
    expect(screen.getByText('540 / 150')).toBeInTheDocument();
  });

  it('shows a message when no stock levels were received yet', () => {
    render(StockCard, { props: { stock: [] } });

    expect(screen.getByText('No stock levels received yet')).toBeInTheDocument();
  });
});

/** Opens the restock form, picks the T-shirt, and fills in a quantity and a reason. */
async function fillInRestock() {
  await fireEvent.click(screen.getByRole('button', { name: 'Extra restock' }));
  await fireEvent.change(screen.getByLabelText('Product'), { target: { value: 'TSH-WHT-M-001' } });
  await fireEvent.input(screen.getByLabelText('Quantity'), { target: { value: '300' } });
  await fireEvent.input(screen.getByLabelText('Reason'), { target: { value: 'Christmas peak' } });
}

const stock = [
  stockItem({ sku: 'MUG-WHT-330ML-001', product_name: 'Mug' }),
  stockItem({ sku: 'TSH-WHT-M-001', product_name: 'T-shirt' })
];

/** Tests for US-CT-30: an extra restock for one SKU from the stock card. */
describe('StockCard extra restock', () => {
  it('AC3: sends an extra restock with the chosen SKU and the quantity the employee entered', async () => {
    vi.mocked(requestAction).mockResolvedValueOnce();
    render(StockCard, { props: { stock } });

    await fillInRestock();
    await fireEvent.click(screen.getByRole('button', { name: 'Send request' }));

    expect(requestAction).toHaveBeenCalledWith({
      action_type: 'EXTRA_RESTOCK',
      sku: 'TSH-WHT-M-001',
      quantity: 300,
      reason: 'Christmas peak'
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Extra restock sent for TSH-WHT-M-001');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('AC3: offers every SKU and names Hong Kong Novelty Goods in the form', async () => {
    render(StockCard, { props: { stock } });

    await fireEvent.click(screen.getByRole('button', { name: 'Extra restock' }));

    expect(screen.getByRole('option', { name: 'Mug (MUG-WHT-330ML-001)' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'T-shirt (TSH-WHT-M-001)' })).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Extra restock?' })).toHaveTextContent('Hong Kong Novelty Goods');
  });

  it('keeps the form open with an error when the request fails', async () => {
    vi.mocked(requestAction).mockRejectedValueOnce(new Error('Could not send the request (404)'));
    render(StockCard, { props: { stock } });

    await fillInRestock();
    await fireEvent.click(screen.getByRole('button', { name: 'Send request' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('The request could not be sent. Try again.');
    expect(screen.getByLabelText('Quantity')).toHaveValue(300);
  });

  it('disables the extra restock while no stock levels were received', () => {
    render(StockCard, { props: { stock: [] } });

    expect(screen.getByRole('button', { name: 'Extra restock' })).toBeDisabled();
  });
});

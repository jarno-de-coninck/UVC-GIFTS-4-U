/**
 * Component tests for the "Warehouse stock" card of the overview.
 *
 * `requestAction` is mocked, so the tests don't need the API gateway.
 *
 * @module tests/components/organisms/StockCard
 */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi, onTestFinished } from 'vitest';
import StockCard from '../../../src/lib/components/organisms/StockCard.svelte';
import { fetchAffectedOrders, requestAction } from '../../../src/lib/api.js';
import { order, stockItem } from '../../helpers/testData.js';

vi.mock('../../../src/lib/api.js', () => ({ requestAction: vi.fn(), fetchAffectedOrders: vi.fn() }));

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

/** The row of an SKU on the stock card, and the coloured part of its stock bar. */
const rowOf = (sku: string) => {
  const row = screen.getByText(sku).closest('.mb-2\\.5') as HTMLElement;
  return { row, bar: row.querySelector('[aria-hidden="true"] > div') as HTMLElement };
};

/** Tests for US-CT-22 AC3: SKUs below their reorder point are marked as stock risk. */
describe('StockCard stock risk', () => {
  it('AC3: marks a stock risk with a "Stock risk" label, a warning icon and a magenta bar', () => {
    render(StockCard, { props: { stock: [stockItem({ current_stock: 12, reorder_point: 20, is_stock_risk: true })] } });

    const badge = screen.getByText('Stock risk').parentElement as HTMLElement;
    expect(badge).toHaveTextContent('warning');
    expect(badge).toHaveClass('bg-yellow');
    expect(rowOf('MUG-WHT-330ML-001').bar).toHaveClass('bg-magenta');
  });

  it('AC3: shows no stock risk for an SKU at or above its reorder point', () => {
    render(StockCard, { props: { stock: [stockItem({ current_stock: 20, reorder_point: 20, is_stock_risk: false })] } });

    expect(screen.queryByText('Stock risk')).not.toBeInTheDocument();
    expect(rowOf('MUG-WHT-330ML-001').bar).toHaveClass('bg-blue');
  });

  it('AC3: shows "Out of stock" as a problem, with an empty bar, instead of "Stock risk" at 0', () => {
    render(StockCard, { props: { stock: [stockItem({ current_stock: 0, reorder_point: 30, is_stock_risk: true })] } });

    expect(screen.queryByText('Stock risk')).not.toBeInTheDocument();
    expect(screen.getByText('Out of stock').parentElement).toHaveClass('border-magenta');
    const { row, bar } = rowOf('MUG-WHT-330ML-001');
    expect(bar.style.width).toBe('0%');
    expect(row).not.toHaveClass('opacity-50');
  });

  it('AC3: shows a negative stock level as "Out of stock" with an empty bar, not a full one', () => {
    render(StockCard, { props: { stock: [stockItem({ current_stock: -3, reorder_point: 20, is_stock_risk: true })] } });

    expect(screen.getByText('Out of stock')).toBeInTheDocument();
    expect(screen.queryByText('Stock risk')).not.toBeInTheDocument();
    expect(rowOf('MUG-WHT-330ML-001').bar.style.width).toBe('0%');
  });

  it('greys out an SKU without stock that the Warehouse does not restock (reorder point 0)', () => {
    render(StockCard, { props: { stock: [stockItem({ current_stock: 0, reorder_point: 0, is_stock_risk: false })] } });

    const { row, bar } = rowOf('MUG-WHT-330ML-001');
    expect(row).toHaveClass('opacity-50');
    // Still labelled, so the grey never relies on colour alone, but not as a problem
    expect(screen.getByText('Out of stock').parentElement).not.toHaveClass('border-magenta');
    expect(bar.style.width).toBe('0%');
  });

  it('does not grey out an SKU with a reorder point of 0 that still has stock', () => {
    render(StockCard, { props: { stock: [stockItem({ current_stock: 5, reorder_point: 0, is_stock_risk: false })] } });

    expect(rowOf('MUG-WHT-330ML-001').row).not.toHaveClass('opacity-50');
    expect(screen.queryByText('Out of stock')).not.toBeInTheDocument();
  });
});

/** Tests for US-CT-23 AC1: a short SKU on the stock card opens the orders that wait for it. */
describe('StockCard affected orders', () => {
  it('AC1: makes the SKU of a stock risk and of an out of stock SKU clickable, and not of a SKU with enough stock', () => {
    const stock = [
      stockItem({ sku: 'MUG-WHT-330ML-001', current_stock: 12, reorder_point: 20, is_stock_risk: true }),
      stockItem({ sku: 'CAP-RED-OS-001', current_stock: 0, reorder_point: 0, is_stock_risk: false }),
      stockItem({ sku: 'TSH-WHT-M-001', current_stock: 540, reorder_point: 150, is_stock_risk: false })
    ];

    render(StockCard, { props: { stock } });

    expect(screen.getByRole('button', { name: 'MUG-WHT-330ML-001' })).toBeInTheDocument();
    // Out of stock without restock: orders can still wait for it
    expect(screen.getByRole('button', { name: 'CAP-RED-OS-001' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'TSH-WHT-M-001' })).not.toBeInTheDocument();
  });

  it('AC1: opens the affected orders of the clicked SKU, and closes them again', async () => {
    vi.mocked(fetchAffectedOrders).mockResolvedValueOnce([order({ order_number: 'G4U-2026-000123' })]);
    render(StockCard, { props: { stock: [stockItem({ current_stock: 12, reorder_point: 20, is_stock_risk: true })] } });

    await fireEvent.click(screen.getByRole('button', { name: 'MUG-WHT-330ML-001' }));

    expect(fetchAffectedOrders).toHaveBeenCalledWith('MUG-WHT-330ML-001');
    expect(await screen.findByText('G4U-2026-000123')).toBeInTheDocument();
    await fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('gives the focus back to the SKU after the dialog closes, so a keyboard user continues there', async () => {
    vi.mocked(fetchAffectedOrders).mockResolvedValueOnce([]);
    render(StockCard, { props: { stock: [stockItem({ current_stock: 12, reorder_point: 20, is_stock_risk: true })] } });
    const sku = screen.getByRole('button', { name: 'MUG-WHT-330ML-001' });

    // fireEvent.click doesn't focus, as a real click or Enter does
    sku.focus();
    await fireEvent.click(sku);
    await fireEvent.keyDown(window, { key: 'Escape' });

    expect(sku).toHaveFocus();
  });

  it('tells a screen reader that the SKU opens a dialog', () => {
    render(StockCard, { props: { stock: [stockItem({ current_stock: 12, reorder_point: 20, is_stock_risk: true })] } });

    expect(screen.getByRole('button', { name: 'MUG-WHT-330ML-001' })).toHaveAttribute('aria-haspopup', 'dialog');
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

  it('AC5: disables "Extra restock" for 5 seconds after the request was sent', async () => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    vi.mocked(requestAction).mockResolvedValueOnce();
    render(StockCard, { props: { stock } });
    await fillInRestock();

    await fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    // Lets the sent request finish without moving the clock
    await vi.advanceTimersByTimeAsync(0);

    expect(screen.getByRole('button', { name: 'Extra restock' })).toBeDisabled();
    await vi.advanceTimersByTimeAsync(4999);
    expect(screen.getByRole('button', { name: 'Extra restock' })).toBeDisabled();
    await vi.advanceTimersByTimeAsync(1);
    expect(screen.getByRole('button', { name: 'Extra restock' })).toBeEnabled();
  });

  it('keeps "Extra restock" enabled when the request fails, so the employee can try again', async () => {
    vi.mocked(requestAction).mockRejectedValueOnce(new Error('Could not send the request (500)'));
    render(StockCard, { props: { stock } });
    await fillInRestock();
    await fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
    await screen.findByRole('alert');

    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByRole('button', { name: 'Extra restock' })).toBeEnabled();
  });

  it('disables the extra restock while no stock levels were received', () => {
    render(StockCard, { props: { stock: [] } });

    expect(screen.getByRole('button', { name: 'Extra restock' })).toBeDisabled();
  });
});

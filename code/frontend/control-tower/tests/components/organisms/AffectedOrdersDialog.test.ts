/**
 * Component tests for the dialog with the open orders that wait for a short SKU.
 *
 * `fetchAffectedOrders` is mocked, so the tests don't need the API gateway.
 *
 * @module tests/components/organisms/AffectedOrdersDialog
 */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import AffectedOrdersDialog from '../../../src/lib/components/organisms/AffectedOrdersDialog.svelte';
import { fetchAffectedOrders } from '../../../src/lib/api.js';
import { order } from '../../helpers/testData.js';

vi.mock('../../../src/lib/api.js', () => ({ fetchAffectedOrders: vi.fn() }));

/** Tests for US-CT-23 AC1: clicking a short SKU shows the open orders that wait for it. */
describe('AffectedOrdersDialog', () => {
  it('AC1: shows the affected orders of the SKU in a dialog named after it', async () => {
    vi.mocked(fetchAffectedOrders).mockResolvedValueOnce([order({ order_number: 'G4U-2026-000123' })]);

    render(AffectedOrdersDialog, { props: { sku: 'MUG-WHT-330ML-001', onclose: vi.fn() } });

    expect(screen.getByRole('dialog', { name: 'Open orders affected by MUG-WHT-330ML-001' })).toBeInTheDocument();
    expect(await screen.findByText('G4U-2026-000123')).toBeInTheDocument();
    expect(fetchAffectedOrders).toHaveBeenCalledWith('MUG-WHT-330ML-001');
  });

  it('shows that the orders are loading until they are in', () => {
    // Never resolves, so the dialog stays loading
    vi.mocked(fetchAffectedOrders).mockReturnValueOnce(new Promise(() => {}));

    render(AffectedOrdersDialog, { props: { sku: 'MUG-WHT-330ML-001', onclose: vi.fn() } });

    expect(screen.getByText('Loading orders…')).toBeInTheDocument();
  });

  it('shows an error when the orders could not be loaded', async () => {
    vi.mocked(fetchAffectedOrders).mockRejectedValueOnce(new Error('Could not load the affected orders (500)'));

    render(AffectedOrdersDialog, { props: { sku: 'MUG-WHT-330ML-001', onclose: vi.fn() } });

    expect(await screen.findByRole('alert')).toHaveTextContent('The affected orders could not be loaded. Try again.');
  });

  it('closes with the Close button, which has the focus when the dialog opens', async () => {
    vi.mocked(fetchAffectedOrders).mockResolvedValueOnce([]);
    const onclose = vi.fn();
    render(AffectedOrdersDialog, { props: { sku: 'MUG-WHT-330ML-001', onclose } });

    const close = screen.getByRole('button', { name: 'Close' });
    expect(close).toHaveFocus();
    await fireEvent.click(close);

    expect(onclose).toHaveBeenCalledOnce();
  });

  it('closes on Escape', async () => {
    vi.mocked(fetchAffectedOrders).mockResolvedValueOnce([]);
    const onclose = vi.fn();
    render(AffectedOrdersDialog, { props: { sku: 'MUG-WHT-330ML-001', onclose } });

    await fireEvent.keyDown(window, { key: 'Escape' });

    expect(onclose).toHaveBeenCalledOnce();
  });
});

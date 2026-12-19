/**
 * Component tests for the dialog with the delays and errors of one company.
 *
 * `fetchPartnerProblems` is mocked, so the tests don't need the API gateway.
 *
 * @module tests/components/organisms/PartnerProblemsDialog
 */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import PartnerProblemsDialog from '../../../src/lib/components/organisms/PartnerProblemsDialog.svelte';
import { fetchPartnerProblems } from '../../../src/lib/api.js';
import { partnerProblem } from '../../helpers/testData.js';

vi.mock('../../../src/lib/api.js', () => ({ fetchPartnerProblems: vi.fn() }));

const period = { from: '2026-09-28', to: '2026-12-19' };

/** Opens the dialog for DHL. */
function renderDialog() {
  const onclose = vi.fn();
  render(PartnerProblemsDialog, { props: { partner: 'DHL', period, onclose } });
  return onclose;
}

/** Tests for US-CT-36 AC4: clicking a company shows its delays and errors in the period. */
describe('PartnerProblemsDialog', () => {
  it('AC4: lists the delays and errors of the company in the period', async () => {
    vi.mocked(fetchPartnerProblems).mockResolvedValueOnce([
      partnerProblem({ event_id: '1', kind: 'ERROR', exception_type: 'LOST_PACKAGE', reason: 'Not scanned for three days' }),
      partnerProblem({ event_id: '2', kind: 'DELAY', exception_type: 'CUSTOMS_DELAY', reason: 'Papers missing', occurred_at: '2026-11-26T08:00:00.000Z' })
    ]);

    renderDialog();

    expect(screen.getByRole('dialog', { name: 'Delays and errors of DHL' })).toBeInTheDocument();
    expect(screen.getByText('28-09-2026 to 19-12-2026, newest first')).toBeInTheDocument();
    expect(fetchPartnerProblems).toHaveBeenCalledWith('DHL', period);
    const [, lost, customs] = await screen.findAllByRole('row');
    const cells = (row: HTMLElement) => Array.from(row.children, (cell) => cell.textContent?.trim());
    expect(cells(lost)).toEqual(['27 Nov 2026', 'Error', 'Lost package Not scanned for three days', 'G4U-2026-000123']);
    expect(cells(customs)).toEqual(['26 Nov 2026', 'Delay', 'Stuck in customs Papers missing', 'G4U-2026-000123']);
  });

  it('AC4: links to the order, and shows the SKU that is short under it', async () => {
    vi.mocked(fetchPartnerProblems).mockResolvedValueOnce([partnerProblem({ order_id: '1', order_number: 'G4U-1', sku: 'MUG-WHT-330ML-001' })]);

    renderDialog();

    expect(await screen.findByRole('link', { name: 'G4U-1' })).toHaveAttribute('href', '/orders/1');
    expect(screen.getByText('MUG-WHT-330ML-001')).toBeInTheDocument();
  });

  it('AC4: shows only the SKU for a restock, which has no order', async () => {
    vi.mocked(fetchPartnerProblems).mockResolvedValueOnce([partnerProblem({ order_id: null, order_number: null, sku: 'MUG-WHT-330ML-001' })]);

    renderDialog();

    expect(await screen.findByText('MUG-WHT-330ML-001')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByText('Unknown order')).not.toBeInTheDocument();
  });

  it('says so when the Control Tower does not know the order', async () => {
    vi.mocked(fetchPartnerProblems).mockResolvedValueOnce([partnerProblem({ order_id: null, order_number: null })]);

    renderDialog();

    expect(await screen.findByText('Unknown order')).toBeInTheDocument();
  });

  it('says so when the company has no delays or errors', async () => {
    vi.mocked(fetchPartnerProblems).mockResolvedValueOnce([]);

    renderDialog();

    expect(await screen.findByText('No delays or errors in this period')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows an error when the list could not be loaded', async () => {
    vi.mocked(fetchPartnerProblems).mockRejectedValueOnce(new Error('Could not load the delays and errors of DHL (500)'));

    renderDialog();

    expect(await screen.findByRole('alert')).toHaveTextContent('The delays and errors could not be loaded. Try again.');
  });

  it('closes with the Close button, which has the focus when the dialog opens, and on Escape', async () => {
    vi.mocked(fetchPartnerProblems).mockResolvedValueOnce([]);
    const onclose = renderDialog();

    const close = screen.getByRole('button', { name: 'Close' });
    expect(close).toHaveFocus();
    await fireEvent.click(close);
    await fireEvent.keyDown(window, { key: 'Escape' });

    expect(onclose).toHaveBeenCalledTimes(2);
  });
});

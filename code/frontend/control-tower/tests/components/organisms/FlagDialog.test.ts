/**
 * Component tests for the "Flag order" dialog of the order detail page.
 *
 * `flagOrder` is mocked, so the tests don't need the API gateway.
 *
 * @module tests/components/organisms/FlagDialog
 */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import FlagDialog from '../../../src/lib/components/organisms/FlagDialog.svelte';
import { flagOrder } from '../../../src/lib/api.js';
import { ConflictError } from '../../../src/lib/errors.js';
import { order } from '../../helpers/testData.js';

vi.mock('../../../src/lib/api.js', () => ({ flagOrder: vi.fn() }));

const printzOrder = order({ order_id: 'order-1', order_number: 'G4U-1', responsible_partner: 'PRINTZ' });

/** Opens the dialog for an order, with spies for its callbacks. */
function renderDialog(forOrder = printzOrder) {
  const onsaved = vi.fn();
  const onclose = vi.fn();
  render(FlagDialog, { props: { order: forOrder, onsaved, onclose } });
  return { onsaved, onclose };
}

/** Describes the issue and clicks "Flag order". */
async function submit(issue: string) {
  await fireEvent.input(screen.getByLabelText('Issue'), { target: { value: issue } });
  await fireEvent.click(screen.getByRole('button', { name: 'Flag order' }));
}

beforeEach(() => {
  vi.mocked(flagOrder).mockReset();
});

/** Tests for US-CT-25: the employee flags an order with an issue and the responsible partner. */
describe('FlagDialog', () => {
  it('US-CT-25 AC1: flags the order with the described issue, hands back the saved order and closes', async () => {
    const saved = { ...printzOrder, is_flagged: true };
    vi.mocked(flagOrder).mockResolvedValueOnce(saved);
    const { onsaved, onclose } = renderDialog();

    await submit('Wrong logo');

    await vi.waitFor(() => expect(onclose).toHaveBeenCalledOnce());
    expect(flagOrder).toHaveBeenCalledWith('order-1', 'Wrong logo', 'PRINTZ');
    expect(onsaved).toHaveBeenCalledWith(saved);
  });

  it('US-CT-25 AC4: starts at the responsible partner of the order, and the employee can choose another', async () => {
    vi.mocked(flagOrder).mockResolvedValueOnce(printzOrder);
    renderDialog();
    expect(screen.getByLabelText('Responsible partner')).toHaveDisplayValue('PRINTZ');

    await fireEvent.change(screen.getByLabelText('Responsible partner'), { target: { value: 'HK_EXPORT' } });
    await submit('Wrong logo');

    expect(flagOrder).toHaveBeenCalledWith('order-1', 'Wrong logo', 'HK_EXPORT');
  });

  it('asks for a partner when the order has none', () => {
    renderDialog({ ...printzOrder, responsible_partner: null });

    expect(screen.getByLabelText('Responsible partner')).toHaveDisplayValue('Choose a partner');
    expect(screen.getByLabelText('Responsible partner')).toBeInvalid();
  });

  it('asks for the issue when it is only spaces', async () => {
    renderDialog();

    await submit('   ');

    expect(screen.getByRole('alert')).toHaveTextContent('Describe the issue.');
    expect(flagOrder).not.toHaveBeenCalled();
  });

  it('accepts an issue as long as the API does', () => {
    renderDialog();

    expect(screen.getByLabelText('Issue')).toHaveAttribute('maxlength', '2000');
  });

  it('stays open with the typed issue and says why when the order was flagged in the meantime', async () => {
    vi.mocked(flagOrder).mockRejectedValueOnce(new ConflictError('Order G4U-1 is already flagged.'));
    const { onsaved, onclose } = renderDialog();

    await submit('Wrong logo');

    expect(await screen.findByRole('alert')).toHaveTextContent('Order G4U-1 is already flagged.');
    expect(screen.getByLabelText('Issue')).toHaveValue('Wrong logo');
    expect(onsaved).not.toHaveBeenCalled();
    expect(onclose).not.toHaveBeenCalled();
  });
});

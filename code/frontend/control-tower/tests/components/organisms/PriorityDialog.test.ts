/**
 * Component tests for the "Change priority" dialog of the order detail page.
 *
 * `setPriority` is mocked, so the tests don't need the API gateway.
 *
 * @module tests/components/organisms/PriorityDialog
 */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import PriorityDialog from '../../../src/lib/components/organisms/PriorityDialog.svelte';
import { setPriority } from '../../../src/lib/api.js';
import { ConflictError } from '../../../src/lib/errors.js';
import { order } from '../../helpers/testData.js';

vi.mock('../../../src/lib/api.js', () => ({ setPriority: vi.fn() }));

const normalOrder = order({ order_id: 'order-1', order_number: 'G4U-1', is_priority: false });

/** Opens the dialog for an order, with spies for its callbacks. */
function renderDialog(forOrder = normalOrder) {
  const onsaved = vi.fn();
  const onclose = vi.fn();
  render(PriorityDialog, { props: { order: forOrder, onsaved, onclose } });
  return { onsaved, onclose };
}

beforeEach(() => {
  vi.mocked(setPriority).mockReset();
});

/** Tests for US-CT-16: the employee changes the priority of an order. */
describe('PriorityDialog', () => {
  it.each([
    [false, 'Normal'],
    [true, 'Priority']
  ])('starts at the current priority: is_priority %s is "%s"', (isPriority, option) => {
    renderDialog(order({ is_priority: isPriority }));

    expect(screen.getByRole('radio', { name: option })).toBeChecked();
    expect(screen.getByRole('radio', { name: option })).toHaveFocus();
  });

  it.each([
    ['Priority', false, true],
    ['Normal', true, false]
  ])('US-CT-16 AC1: saves the choice "%s" and hands back the saved order', async (option, isPriority, newPriority) => {
    const saved = { ...normalOrder, is_priority: newPriority };
    vi.mocked(setPriority).mockResolvedValueOnce(saved);
    const { onsaved } = renderDialog({ ...normalOrder, is_priority: isPriority });

    await fireEvent.click(screen.getByRole('radio', { name: option }));
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(setPriority).toHaveBeenCalledWith('order-1', newPriority);
    await vi.waitFor(() => expect(onsaved).toHaveBeenCalledWith(saved));
  });

  it('saves the chosen option, not the opposite of the current priority', async () => {
    vi.mocked(setPriority).mockResolvedValueOnce({ ...normalOrder, is_priority: true });
    renderDialog({ ...normalOrder, is_priority: true });

    // The employee keeps "Priority" and saves
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(setPriority).toHaveBeenCalledWith('order-1', true);
  });

  it('keeps the dialog open with an error when the change could not be saved', async () => {
    vi.mocked(setPriority).mockRejectedValueOnce(new Error('Could not change the priority (500)'));
    const { onsaved } = renderDialog();

    await fireEvent.click(screen.getByRole('radio', { name: 'Priority' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('The priority could not be saved. Try again.');
    expect(screen.getByRole('radio', { name: 'Priority' })).toBeChecked();
    expect(onsaved).not.toHaveBeenCalled();
  });

  it('shows the message of the API when the order was delivered in the meantime', async () => {
    vi.mocked(setPriority).mockRejectedValueOnce(new ConflictError('Order G4U-1 is already delivered.'));
    renderDialog();

    await fireEvent.click(screen.getByRole('radio', { name: 'Priority' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Order G4U-1 is already delivered.');
  });

  it('sends one change when Save is clicked twice', async () => {
    vi.mocked(setPriority).mockReturnValueOnce(new Promise(() => {}));
    renderDialog();

    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(setPriority).toHaveBeenCalledTimes(1);
  });

  it('closes without saving on Cancel and on Escape', async () => {
    const { onclose } = renderDialog();

    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await fireEvent.keyDown(window, { key: 'Escape' });

    expect(onclose).toHaveBeenCalledTimes(2);
    expect(setPriority).not.toHaveBeenCalled();
  });

  it('is a dialog named by its title', () => {
    renderDialog();

    expect(screen.getByRole('dialog', { name: 'Change priority' })).toBeInTheDocument();
  });
});

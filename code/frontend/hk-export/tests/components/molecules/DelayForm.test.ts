/**
 * Component tests for the DelayForm molecule (US-HK-07 AC1 and AC3).
 *
 * @module tests/components/molecules/DelayForm
 */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import DelayForm from '../../../src/lib/components/molecules/DelayForm.svelte';
import { RefusedError } from '../../../src/lib/errors.js';
import { restockOrder } from '../../helpers/testData.js';

/** Shows the form for an order expected on 16 Dec 2026. */
const renderForm = (send = vi.fn().mockResolvedValue(undefined), onclose = vi.fn()) => {
  const result = render(DelayForm, { props: { order: restockOrder(), send, onclose } });
  return { ...result, send, onclose };
};

/** Fills in the reason and the new date, and saves. */
const fillInAndSave = async (reason: string, date: string) => {
  await fireEvent.input(screen.getByLabelText('Reason'), { target: { value: reason } });
  await fireEvent.input(screen.getByLabelText('New expected delivery date'), { target: { value: date } });
  await fireEvent.click(screen.getByRole('button', { name: 'Save delay' }));
};

/** Tests for the DelayForm molecule. */
describe('DelayForm', () => {
  it('is named after the SKU and starts at the current expected delivery date', () => {
    renderForm();

    expect(screen.getByRole('form', { name: 'Dispatch delay for MUG-WHT-330ML-001' })).toBeInTheDocument();
    expect(screen.getByLabelText('New expected delivery date')).toHaveValue('2026-12-16');
  });

  it('only offers dates after the current expected delivery date in the date picker', () => {
    renderForm();

    expect(screen.getByLabelText('New expected delivery date')).toHaveAttribute('min', '2026-12-17');
  });

  it('moves the first date the picker offers when a live update moved the order', async () => {
    const { rerender } = renderForm();

    await rerender({ order: restockOrder({ expected_delivery_date: '2026-12-18T10:00:00.000Z' }) });

    expect(screen.getByLabelText('New expected delivery date')).toHaveAttribute('min', '2026-12-19');
  });

  it("shows its own message for an empty date, not the browser's", async () => {
    const { send } = renderForm();

    await fillInAndSave('Production running late', '');

    expect(screen.getByRole('alert')).toHaveTextContent('Choose a date after 16 Dec 2026');
    expect(send).not.toHaveBeenCalled();
  });

  it('puts the focus on the reason, so a keyboard user starts there', () => {
    renderForm();

    expect(screen.getByLabelText('Reason')).toHaveFocus();
  });

  it('US-HK-07 AC1: sends the reason and the days between the current and the new date, then closes', async () => {
    const { send, onclose } = renderForm();

    await fillInAndSave('  Production running late  ', '2026-12-19');

    expect(send).toHaveBeenCalledWith('Production running late', 3);
    expect(onclose).toHaveBeenCalled();
  });

  it.each([
    ['the same date', '2026-12-16'],
    ['an earlier date', '2026-12-10']
  ])('US-HK-07 AC3: refuses %s with a clear message and sends nothing', async (_case, date) => {
    const { send, onclose } = renderForm();

    await fillInAndSave('Production running late', date);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Choose a date after 16 Dec 2026: a delay can only move the delivery later.'
    );
    expect(send).not.toHaveBeenCalled();
    expect(onclose).not.toHaveBeenCalled();
  });

  it('refuses a reason of only spaces', async () => {
    const { send } = renderForm();

    await fillInAndSave('   ', '2026-12-19');

    expect(screen.getByRole('alert')).toHaveTextContent('Enter a reason.');
    expect(send).not.toHaveBeenCalled();
  });

  it('counts the days from the date the order has when it is saved, after a live update moved it', async () => {
    const { send, rerender } = renderForm();
    await rerender({ order: restockOrder({ expected_delivery_date: '2026-12-18T10:00:00.000Z' }) });

    await fillInAndSave('Production running late', '2026-12-19');

    expect(send).toHaveBeenCalledWith('Production running late', 1);
  });

  it("shows the API's message and stays open when HK refuses", async () => {
    const message = 'Restock order aaaaaaaa-1111-4111-8111-111111111111 is already fully dispatched and cannot be delayed';
    const { onclose } = renderForm(vi.fn().mockRejectedValue(new RefusedError(message)));

    await fillInAndSave('Production running late', '2026-12-19');

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(onclose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Save delay' })).toBeEnabled();
  });

  it.each([
    ['the API cannot be reached', new TypeError('Failed to fetch')],
    ['HK is down behind the gateway', new Error('Could not delay the restock order (502)')]
  ])('shows a plain message when %s', async (_case, error) => {
    renderForm(vi.fn().mockRejectedValue(error));

    await fillInAndSave('Production running late', '2026-12-19');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The delay could not be saved. Check that the HK Export API is running and try again.'
    );
  });

  it('disables Save while the delay is being saved', async () => {
    renderForm(vi.fn().mockReturnValue(new Promise(() => {})));

    await fillInAndSave('Production running late', '2026-12-19');

    expect(screen.getByRole('button', { name: 'Saving...' })).toBeDisabled();
  });

  it('closes without sending on Cancel', async () => {
    const { send, onclose } = renderForm();

    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onclose).toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
});

/**
 * Component tests for the PrintFailedForm molecule (US-PZ-10 AC1, US-PZ-11 AC1).
 *
 * @module tests/components/molecules/PrintFailedForm
 */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import PrintFailedForm from '../../../src/lib/components/molecules/PrintFailedForm.svelte';
import { RefusedError } from '../../../src/lib/errors.js';
import { REASONS } from '../../../src/lib/reasons.js';
import { printJob } from '../../helpers/testData.js';

/** Renders the form for a printing job, with a send that succeeds unless a test gives its own. */
function renderForm(send = vi.fn().mockResolvedValue(undefined)) {
  const onclose = vi.fn();
  render(PrintFailedForm, { props: { job: printJob({ status: 'PRINTING' }), send, onclose } });
  return { send, onclose };
}

/** Tests for the PrintFailedForm molecule. */
describe('PrintFailedForm', () => {
  it('is named after the order and starts on the reason', () => {
    renderForm();

    expect(screen.getByRole('form', { name: 'Print failed for G4U-2026-000123' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Reason' })).toHaveFocus();
  });

  it('US-PZ-11 AC1: only offers the quality reasons', () => {
    renderForm();

    const options = screen.getAllByRole('option').map((option) => option.textContent);
    expect(options).toEqual(['Choose a reason', ...REASONS.QUALITY]);
  });

  it('asks for a reason and sends nothing when none is chosen', async () => {
    const { send } = renderForm();

    await fireEvent.click(screen.getByRole('button', { name: 'Mark as failed' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Choose a reason.');
    expect(send).not.toHaveBeenCalled();
  });

  it('US-PZ-10 AC1: sends the chosen reason and closes', async () => {
    const { send, onclose } = renderForm();

    await fireEvent.change(screen.getByRole('combobox', { name: 'Reason' }), { target: { value: 'The print is blurry' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Mark as failed' }));

    expect(send).toHaveBeenCalledWith('The print is blurry');
    await vi.waitFor(() => expect(onclose).toHaveBeenCalled());
  });

  it("shows the API's message and stays open when PRINTZ refuses", async () => {
    const message = 'Print job aaaaaaaa-1111-4111-8111-111111111111 is QUEUED, so it is not printing and cannot fail';
    const { onclose } = renderForm(vi.fn().mockRejectedValue(new RefusedError(message)));

    await fireEvent.change(screen.getByRole('combobox', { name: 'Reason' }), { target: { value: 'The print is blurry' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Mark as failed' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(onclose).not.toHaveBeenCalled();
  });

  it('shows a plain message when the API cannot be reached', async () => {
    renderForm(vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await fireEvent.change(screen.getByRole('combobox', { name: 'Reason' }), { target: { value: 'The print is blurry' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Mark as failed' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('The failed print could not be saved. Check that the PRINTZ API is running');
  });

  it('closes on Cancel without sending', async () => {
    const { send, onclose } = renderForm();

    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onclose).toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
});

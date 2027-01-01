/**
 * Component tests for the MachineBreakdownForm molecule (US-PZ-09 AC1, US-PZ-11 AC1).
 *
 * @module tests/components/molecules/MachineBreakdownForm
 */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import MachineBreakdownForm from '../../../src/lib/components/molecules/MachineBreakdownForm.svelte';
import { REASONS } from '../../../src/lib/reasons.js';

/** Renders the form, with a send that succeeds unless a test gives its own. */
function renderForm(send = vi.fn().mockResolvedValue(undefined)) {
  const onclose = vi.fn();
  render(MachineBreakdownForm, { props: { send, onclose } });
  return { send, onclose };
}

/** Fills in the form and submits it. */
async function fill(reason: string, hours: string) {
  if (reason) await fireEvent.change(screen.getByRole('combobox', { name: 'Reason' }), { target: { value: reason } });
  await fireEvent.input(screen.getByRole('spinbutton', { name: 'Expected repair time (hours)' }), {
    target: { value: hours }
  });
  await fireEvent.click(screen.getByRole('button', { name: 'Report breakdown' }));
}

/** Tests for the MachineBreakdownForm molecule. */
describe('MachineBreakdownForm', () => {
  it('is named by its heading and starts on the reason', () => {
    renderForm();

    expect(screen.getByRole('form', { name: 'Machine breakdown' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Reason' })).toHaveFocus();
  });

  it('US-PZ-11 AC1: only offers the time reasons', () => {
    renderForm();

    const options = screen.getAllByRole('option').map((option) => option.textContent);
    expect(options).toEqual(['Choose a reason', ...REASONS.TIME]);
  });

  it('asks for a reason first', async () => {
    const { send } = renderForm();

    await fill('', '4');

    expect(screen.getByRole('alert')).toHaveTextContent('Choose a reason.');
    expect(send).not.toHaveBeenCalled();
  });

  it.each(['', '0', '1.5', '-2'])('refuses the repair time "%s"', async (hours) => {
    const { send } = renderForm();

    await fill('The printer is jammed', hours);

    expect(screen.getByRole('alert')).toHaveTextContent('Enter a repair time of at least 1 whole hour.');
    expect(send).not.toHaveBeenCalled();
  });

  it('US-PZ-09 AC1: sends the reason and the repair time, then closes', async () => {
    const { send, onclose } = renderForm();

    await fill('The print head broke down', '24');

    expect(send).toHaveBeenCalledWith('The print head broke down', 24);
    await vi.waitFor(() => expect(onclose).toHaveBeenCalled());
  });

  it('stays open with a plain message when the API cannot be reached', async () => {
    const { onclose } = renderForm(vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await fill('The printer is jammed', '2');

    expect(await screen.findByRole('alert')).toHaveTextContent('The machine breakdown could not be saved.');
    expect(onclose).not.toHaveBeenCalled();
  });

  it('closes on Cancel without sending', async () => {
    const { send, onclose } = renderForm();

    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onclose).toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
});

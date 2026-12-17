/**
 * Component tests for the NotesCard organism. `saveNotes` is mocked, so they don't need the API gateway.
 *
 * @module tests/components/organisms/NotesCard
 */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import NotesCard from '../../../src/lib/components/organisms/NotesCard.svelte';
import { saveNotes } from '../../../src/lib/api.js';
import { order } from '../../helpers/testData.js';
import type { TrackedOrder } from '../../../src/lib/types.js';

vi.mock('../../../src/lib/api.js', () => ({ saveNotes: vi.fn() }));

/** The notes field of the card. */
const notesField = () => screen.getByRole('textbox', { name: 'Notes' });

/** Tests for US-CT-21 AC8: the employee's own note on the order detail page. */
describe('NotesCard', () => {
  it('AC8: shows the saved note in the field', () => {
    render(NotesCard, { props: { orderId: '1', notes: 'Customer called about the colour' } });

    expect(notesField()).toHaveValue('Customer called about the colour');
  });

  it('AC8: starts with an empty field when the order has no note', () => {
    render(NotesCard, { props: { orderId: '1', notes: null } });

    expect(notesField()).toHaveValue('');
  });

  it('AC8: saves the typed note and says it was saved', async () => {
    vi.mocked(saveNotes).mockResolvedValueOnce(order({ order_id: '1', notes: 'Customer called about the colour' }));
    render(NotesCard, { props: { orderId: '1', notes: null } });

    await fireEvent.input(notesField(), { target: { value: 'Customer called about the colour' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Save note' }));

    expect(saveNotes).toHaveBeenCalledWith('1', 'Customer called about the colour');
    expect(await screen.findByRole('status')).toHaveTextContent('Note saved');
  });

  it('AC8: shows the note as the API saved it, so a blank note becomes an empty field', async () => {
    vi.mocked(saveNotes).mockResolvedValueOnce(order({ order_id: '1', notes: null }));
    render(NotesCard, { props: { orderId: '1', notes: 'First note' } });

    await fireEvent.input(notesField(), { target: { value: '   ' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Save note' }));

    await screen.findByRole('status');
    expect(notesField()).toHaveValue('');
  });

  it('hides "Note saved" again as soon as the employee types', async () => {
    vi.mocked(saveNotes).mockResolvedValueOnce(order({ order_id: '1', notes: 'A note' }));
    render(NotesCard, { props: { orderId: '1', notes: null } });
    await fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
    await screen.findByRole('status');

    await fireEvent.input(notesField(), { target: { value: 'A note, changed' } });

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('keeps the typed note and says why when saving fails', async () => {
    vi.mocked(saveNotes).mockRejectedValueOnce(new Error('Could not save the note (500)'));
    render(NotesCard, { props: { orderId: '1', notes: null } });

    await fireEvent.input(notesField(), { target: { value: 'Customer called about the colour' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Save note' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('The note could not be saved. Try again.');
    expect(notesField()).toHaveValue('Customer called about the colour');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('makes the field read-only while the note is saving, so the answer cannot overwrite new typing', async () => {
    let finishSave: (saved: TrackedOrder) => void = () => {};
    vi.mocked(saveNotes).mockReturnValueOnce(new Promise((resolve) => (finishSave = resolve)));
    render(NotesCard, { props: { orderId: '1', notes: null } });

    await fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
    expect(notesField()).toHaveAttribute('readonly');

    finishSave(order({ order_id: '1', notes: 'A note' }));
    await screen.findByRole('status');
    expect(notesField()).not.toHaveAttribute('readonly');
  });

  it('accepts at most 2000 characters, as the API does', () => {
    render(NotesCard, { props: { orderId: '1', notes: null } });

    expect(notesField()).toHaveAttribute('maxlength', '2000');
  });

  it('keeps what the employee typed when the order reloads with another note', async () => {
    const { rerender } = render(NotesCard, { props: { orderId: '1', notes: null } });
    await fireEvent.input(notesField(), { target: { value: 'Half a note' } });

    // A live update reloads the order while the employee is typing
    await rerender({ orderId: '1', notes: 'Note from another browser' });

    expect(notesField()).toHaveValue('Half a note');
  });
});

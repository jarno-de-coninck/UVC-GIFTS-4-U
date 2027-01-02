import { render, screen, fireEvent } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import PersonalisationPicker from '../../../src/lib/components/molecules/PersonalisationPicker.svelte';

describe('PersonalisationPicker', () => {
  it('offers None, Text, Photo and Logo, with None chosen at the start', () => {
    render(PersonalisationPicker, { productName: 'Photo mug' });

    expect(screen.getByRole('group', { name: 'Personalise your photo mug' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'None' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Text' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Photo' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Logo' })).not.toBeChecked();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('shows a text field of at most 50 characters when Text is chosen', async () => {
    render(PersonalisationPicker, { productName: 'Photo mug' });

    await fireEvent.click(screen.getByRole('radio', { name: 'Text' }));

    const field = screen.getByRole('textbox', { name: 'Your text' });
    expect(field).toHaveAttribute('maxlength', '50');
    expect(screen.getByText('0/50 characters')).toBeInTheDocument();
  });

  it('counts the characters while typing', async () => {
    render(PersonalisationPicker, { productName: 'Photo mug', choice: 'TEXT' });

    await fireEvent.input(screen.getByRole('textbox', { name: 'Your text' }), { target: { value: 'For Emma' } });

    expect(screen.getByText('8/50 characters')).toBeInTheDocument();
  });
});

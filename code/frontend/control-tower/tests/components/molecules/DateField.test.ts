/**
 * Component tests for the DateField molecule.
 *
 * @module tests/components/molecules/DateField
 */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import DateField from '../../../src/lib/components/molecules/DateField.svelte';

/** The hidden date field whose calendar the button opens. */
const calendarOf = (container: HTMLElement) => container.querySelector('input[type="date"]') as HTMLInputElement;

/** Tests for the DateField molecule: a day typed as DD-MM-YYYY or picked in a calendar. */
describe('DateField', () => {
  it('US-CT-34 AC3: shows the day as DD-MM-YYYY, whatever the language of the computer', () => {
    render(DateField, { props: { label: 'From', value: '2025-12-15' } });

    expect(screen.getByLabelText('From')).toHaveValue('15-12-2025');
    expect(screen.getByLabelText('From')).toHaveAttribute('placeholder', 'DD-MM-YYYY');
  });

  it('US-CT-34 AC3: reads a typed DD-MM-YYYY day and tells the page', async () => {
    const onchange = vi.fn();
    const { container } = render(DateField, { props: { label: 'From', value: '2025-12-15', onchange } });

    await fireEvent.change(screen.getByLabelText('From'), { target: { value: '1-2-2026' } });

    expect(calendarOf(container)).toHaveValue('2026-02-01');
    expect(onchange).toHaveBeenCalledOnce();
  });

  it('makes the day empty when the typed text is not a real date, so the page can ask for one', async () => {
    const { container } = render(DateField, { props: { label: 'From', value: '2025-12-15' } });

    await fireEvent.change(screen.getByLabelText('From'), { target: { value: '31-02-2026' } });

    expect(calendarOf(container)).toHaveValue('');
  });

  it('keeps a mistyped day in the field, so the employee can fix the typo', async () => {
    const onchange = vi.fn();
    const { container } = render(DateField, { props: { label: 'From', value: '2025-12-15', onchange } });

    await fireEvent.change(screen.getByLabelText('From'), { target: { value: '15/12/2025' } });

    expect(screen.getByLabelText('From')).toHaveValue('15/12/2025');
    // Still empty, so the page refuses the period and says why
    expect(calendarOf(container)).toHaveValue('');
    expect(onchange).toHaveBeenCalledOnce();
  });

  it('shows a fixed typo as DD-MM-YYYY', async () => {
    const { container } = render(DateField, { props: { label: 'From', value: '2025-12-15' } });

    await fireEvent.change(screen.getByLabelText('From'), { target: { value: '15/12/2025' } });
    await fireEvent.change(screen.getByLabelText('From'), { target: { value: '15-12-2025' } });

    expect(screen.getByLabelText('From')).toHaveValue('15-12-2025');
    expect(calendarOf(container)).toHaveValue('2025-12-15');
  });

  it('US-CT-34 AC3: shows a day picked in the calendar as DD-MM-YYYY', async () => {
    const { container } = render(DateField, { props: { label: 'From', value: '2025-12-15' } });

    await fireEvent.input(calendarOf(container), { target: { value: '2026-03-09' } });

    expect(screen.getByLabelText('From')).toHaveValue('09-03-2026');
  });

  it('US-CT-34 AC3: opens the calendar from the button', async () => {
    const { container } = render(DateField, { props: { label: 'From', value: '2025-12-15' } });
    // jsdom has no calendar to open
    const showPicker = vi.fn();
    calendarOf(container).showPicker = showPicker;

    await fireEvent.click(screen.getByRole('button', { name: 'From: open the calendar' }));

    expect(showPicker).toHaveBeenCalledOnce();
  });

  it('hides the calendar field from a screen reader and the tab key, as the text field does its job', () => {
    const { container } = render(DateField, { props: { label: 'From', value: '2025-12-15' } });

    expect(calendarOf(container)).toHaveAttribute('aria-hidden', 'true');
    expect(calendarOf(container)).toHaveAttribute('tabindex', '-1');
  });
});

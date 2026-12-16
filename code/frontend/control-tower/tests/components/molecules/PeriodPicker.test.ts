/**
 * Component tests for the PeriodPicker molecule.
 *
 * @module tests/components/molecules/PeriodPicker
 */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import PeriodPicker from '../../../src/lib/components/molecules/PeriodPicker.svelte';

/** Tests for the PeriodPicker molecule: a start and an end date. */
describe('PeriodPicker', () => {
  it('US-CT-34 AC3: shows the start and end date as DD-MM-YYYY', () => {
    render(PeriodPicker, { props: { from: '2026-11-02', to: '2026-11-22' } });

    expect(screen.getByLabelText('From')).toHaveValue('02-11-2026');
    expect(screen.getByLabelText('To')).toHaveValue('22-11-2026');
  });

  it('US-CT-34 AC3: offers no start after the end and no end before the start in the calendars', () => {
    const { container } = render(PeriodPicker, { props: { from: '2026-11-02', to: '2026-11-22' } });

    const [fromCalendar, toCalendar] = container.querySelectorAll('input[type="date"]');
    expect(fromCalendar).toHaveAttribute('max', '2026-11-22');
    expect(toCalendar).toHaveAttribute('min', '2026-11-02');
  });

  it('US-CT-34 AC3: tells the page when a date changed', async () => {
    const onchange = vi.fn();
    render(PeriodPicker, { props: { from: '2026-11-02', to: '2026-11-22', onchange } });

    await fireEvent.change(screen.getByLabelText('To'), { target: { value: '29-11-2026' } });

    expect(onchange).toHaveBeenCalledOnce();
  });
});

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
  it('US-CT-34 AC3: shows the start and end date', () => {
    render(PeriodPicker, { props: { from: '2026-11-02', to: '2026-11-22' } });

    expect(screen.getByLabelText('From')).toHaveValue('2026-11-02');
    expect(screen.getByLabelText('To')).toHaveValue('2026-11-22');
  });

  it('US-CT-34 AC3: offers no start after the end and no end before the start', () => {
    render(PeriodPicker, { props: { from: '2026-11-02', to: '2026-11-22' } });

    expect(screen.getByLabelText('From')).toHaveAttribute('max', '2026-11-22');
    expect(screen.getByLabelText('To')).toHaveAttribute('min', '2026-11-02');
  });

  it('US-CT-34 AC3: tells the page when a date changed', async () => {
    const onchange = vi.fn();
    render(PeriodPicker, { props: { from: '2026-11-02', to: '2026-11-22', onchange } });

    await fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-11-29' } });

    expect(onchange).toHaveBeenCalledOnce();
  });
});

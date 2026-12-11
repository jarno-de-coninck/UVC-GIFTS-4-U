/**
 * Component test for the bar chart with one bar per week.
 *
 * @module tests/components/organisms/WeeklyChart
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import WeeklyChart from '../../../src/lib/components/organisms/WeeklyChart.svelte';

/** The bar inside every week of the chart, oldest week first. */
const bars = () => screen.getAllByRole('listitem').map((week) => week.querySelector('.bg-blue') as HTMLElement);

/** Tests for the weekly chart of the Insights page. */
describe('WeeklyChart', () => {
  it('US-CT-34 AC1: shows the title and one bar with its number per week', () => {
    const weeks = [
      { week_start_date: '2026-11-16', value: 3 },
      { week_start_date: '2026-11-23', value: 5 }
    ];

    render(WeeklyChart, { props: { title: 'Orders per week', weeks } });

    expect(screen.getByText('Orders per week')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((week) => week.getAttribute('aria-label'))).toEqual([
      'Week of 16 Nov 2026: 3',
      'Week of 23 Nov 2026: 5'
    ]);
  });

  it('US-CT-34 AC1: makes the busiest week the full height and the others in proportion', () => {
    const weeks = [
      { week_start_date: '2026-11-16', value: 2 },
      { week_start_date: '2026-11-23', value: 8 }
    ];

    render(WeeklyChart, { props: { title: 'Orders per week', weeks } });

    expect(bars().map((bar) => bar.style.height)).toEqual(['35px', '140px']);
  });

  it('US-CT-34 AC1: shows weeks without orders as empty bars, without dividing by 0', () => {
    const weeks = [
      { week_start_date: '2026-11-16', value: 0 },
      { week_start_date: '2026-11-23', value: 0 }
    ];

    render(WeeklyChart, { props: { title: 'Orders per week', weeks } });

    expect(bars().map((bar) => bar.style.height)).toEqual(['0px', '0px']);
  });
});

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

  it('US-CT-34 AC2: shows a week without a known number as unknown, not as 0, and scales the other weeks', () => {
    const weeks = [
      { week_start_date: '2026-11-16', value: null },
      { week_start_date: '2026-11-23', value: 40 }
    ];

    render(WeeklyChart, { props: { title: 'Stock per week', weeks } });

    const [unknown, known] = screen.getAllByRole('listitem');
    expect(unknown).toHaveAttribute('aria-label', 'Week of 16 Nov 2026: unknown');
    expect(unknown).toHaveTextContent('–');
    expect(known).toHaveAttribute('aria-label', 'Week of 23 Nov 2026: 40');
    expect(bars().map((bar) => bar.style.height)).toEqual(['0px', '140px']);
  });

  /** The Mondays of `count` weeks from 6 January 2025, each with its index as number. */
  const manyWeeks = (count: number) =>
    Array.from({ length: count }, (_, index) => ({
      week_start_date: new Date(Date.UTC(2025, 0, 6 + index * 7)).toISOString().slice(0, 10),
      value: index
    }));

  /** The dates under the bars that can be seen. */
  const visibleDates = () =>
    screen
      .getAllByRole('listitem')
      .map((week) => week.lastElementChild as HTMLElement)
      .filter((date) => !date.classList.contains('invisible'))
      .map((date) => date.textContent?.trim());

  it('US-CT-34 AC3: shows the number and date of every week when 13 weeks fit', () => {
    render(WeeklyChart, { props: { title: 'Orders per week', weeks: manyWeeks(13) } });

    expect(visibleDates()).toHaveLength(13);
    expect(screen.getByText('12')).toBeInTheDocument();
  });

  it('US-CT-34 AC3: shows a date under every 5th week of a year, and no numbers, so the chart stays in its box', () => {
    render(WeeklyChart, { props: { title: 'Orders per week', weeks: manyWeeks(53) } });

    expect(visibleDates()).toEqual(['6 Jan', '10 Feb', '17 Mar', '21 Apr', '26 May', '30 Jun', '4 Aug', '8 Sept', '13 Oct', '17 Nov', '22 Dec']);
    expect(screen.queryByText('12')).not.toBeInTheDocument();
  });

  it('US-CT-34 AC3: still says and shows on hover the number of every week of a long period', () => {
    render(WeeklyChart, { props: { title: 'Orders per week', weeks: manyWeeks(53) } });

    const weeks = screen.getAllByRole('listitem');
    expect(weeks).toHaveLength(53);
    expect(weeks[52]).toHaveAttribute('aria-label', 'Week of 5 Jan 2026: 52');
    expect(weeks[52]).toHaveAttribute('title', 'Week of 5 Jan 2026: 52');
  });
});

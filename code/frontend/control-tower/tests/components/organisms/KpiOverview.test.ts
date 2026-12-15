/**
 * Component test for the KPI cards of the Insights page.
 *
 * @module tests/components/organisms/KpiOverview
 */
import { render, screen, within } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import KpiOverview from '../../../src/lib/components/organisms/KpiOverview.svelte';
import type { Kpi } from '../../../src/lib/types.js';

/** Tests for US-CT-35: the KPI overview. */
describe('KpiOverview', () => {
  it('US-CT-35 AC1: shows the on-time percentage with its unit and status', () => {
    render(KpiOverview, { props: { kpis: [{ name: 'ON_TIME_PERCENTAGE', value: 91.7, status: 'WARNING' }] } });

    const card = screen.getByRole('region', { name: 'On-time delivery' });
    expect(card).toHaveTextContent('91.7%');
    expect(card).toHaveTextContent('Off target');
  });

  it('US-CT-35 AC2: shows the number of open issues without a unit, with its status', () => {
    render(KpiOverview, { props: { kpis: [{ name: 'OPEN_EXCEPTIONS', value: 7, status: 'WARNING' }] } });

    const card = screen.getByRole('region', { name: 'Open issues now' });
    // The whole number is exactly "7": no unit after it
    expect(within(card).getByText('7')).toBeInTheDocument();
    expect(card).toHaveTextContent('Off target');
  });

  it('US-CT-35 AC2: shows 0 open issues as 0, not "-"', () => {
    render(KpiOverview, { props: { kpis: [{ name: 'OPEN_EXCEPTIONS', value: 0, status: 'OK' }] } });

    const card = screen.getByRole('region', { name: 'Open issues now' });
    expect(within(card).getByText('0')).toBeInTheDocument();
    expect(card).toHaveTextContent('On target');
  });

  it('US-CT-35 AC3: shows the average lead time in days, with its status', () => {
    render(KpiOverview, { props: { kpis: [{ name: 'AVERAGE_LEAD_TIME_DAYS', value: 5.5, status: 'WARNING' }] } });

    const card = screen.getByRole('region', { name: 'Average lead time' });
    expect(within(card).getByText('5.5 days')).toBeInTheDocument();
    expect(card).toHaveTextContent('Off target');
  });

  it('US-CT-35 AC1: leaves out a KPI it does not know yet, such as one a newer backend sends', () => {
    const kpis = [
      { name: 'ON_TIME_PERCENTAGE', value: 91.7, status: 'WARNING' },
      { name: 'CARBON_FOOTPRINT', value: 12, status: 'OK' }
    ] as Kpi[];

    render(KpiOverview, { props: { kpis } });

    expect(screen.getAllByRole('region').map((card) => card.getAttribute('aria-label'))).toEqual(['On-time delivery']);
  });

  it('US-CT-35 AC4: shows "-" instead of 0 for a KPI without data', () => {
    render(KpiOverview, { props: { kpis: [{ name: 'ON_TIME_PERCENTAGE', value: null, status: null }] } });

    const card = screen.getByRole('region', { name: 'On-time delivery' });
    expect(card).toHaveTextContent('-');
    expect(card).not.toHaveTextContent('0');
  });
});

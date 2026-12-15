/**
 * Component test for the KPI cards of the Insights page.
 *
 * @module tests/components/organisms/KpiOverview
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import KpiOverview from '../../../src/lib/components/organisms/KpiOverview.svelte';

/** Tests for US-CT-35: the KPI overview. */
describe('KpiOverview', () => {
  it('US-CT-35 AC1: shows the on-time percentage with its unit and status', () => {
    render(KpiOverview, { props: { kpis: [{ name: 'ON_TIME_PERCENTAGE', value: 91.7, status: 'WARNING' }] } });

    const card = screen.getByRole('region', { name: 'On-time delivery' });
    expect(card).toHaveTextContent('91.7%');
    expect(card).toHaveTextContent('Off target');
  });

  it('US-CT-35 AC4: shows "-" instead of 0 for a KPI without data', () => {
    render(KpiOverview, { props: { kpis: [{ name: 'ON_TIME_PERCENTAGE', value: null, status: null }] } });

    const card = screen.getByRole('region', { name: 'On-time delivery' });
    expect(card).toHaveTextContent('-');
    expect(card).not.toHaveTextContent('0');
  });
});

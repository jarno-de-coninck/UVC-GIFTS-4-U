/**
 * Component test for one KPI card of the Insights page.
 *
 * @module tests/components/molecules/KpiCard
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import KpiCard from '../../../src/lib/components/molecules/KpiCard.svelte';

/** Tests for US-CT-35: one KPI with how it is doing. */
describe('KpiCard', () => {
  it('US-CT-35 AC1: shows the name and the number of the KPI', () => {
    render(KpiCard, { props: { label: 'On-time delivery', value: '96%', status: 'OK' } });

    const card = screen.getByRole('region', { name: 'On-time delivery' });
    expect(card).toHaveTextContent('On-time delivery');
    expect(card).toHaveTextContent('96%');
  });

  it.each([
    ['OK', 'On target', 'check_circle'],
    ['WARNING', 'Off target', 'warning'],
    ['CRITICAL', 'Far off target', 'error']
  ] as const)('US-CT-35 AC1: marks a KPI with status %s as "%s" with an icon, so not by colour alone', (status, label, icon) => {
    render(KpiCard, { props: { label: 'On-time delivery', value: '96%', status } });

    const badge = screen.getByText(label).parentElement;
    expect(badge).toHaveTextContent(icon);
  });

  it('US-CT-35 AC1: gives an on-target KPI a blue check, an off-target one yellow and a far-off-target one magenta', () => {
    render(KpiCard, { props: { label: 'A', value: '96%', status: 'OK' } });
    render(KpiCard, { props: { label: 'B', value: '90%', status: 'WARNING' } });
    render(KpiCard, { props: { label: 'C', value: '80%', status: 'CRITICAL' } });

    expect(screen.getByText('On target').parentElement).toHaveClass('[&_.material-icons]:text-blue');
    expect(screen.getByText('Off target').parentElement).toHaveClass('bg-yellow');
    expect(screen.getByText('Far off target').parentElement).toHaveClass('border-magenta');
  });

  it('US-CT-35 AC4: shows no badge without a status', () => {
    render(KpiCard, { props: { label: 'On-time delivery', value: '-', status: null } });

    expect(screen.queryByText(/target/)).not.toBeInTheDocument();
  });
});

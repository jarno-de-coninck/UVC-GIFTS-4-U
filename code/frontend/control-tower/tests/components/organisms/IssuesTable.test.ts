/**
 * Component test for the table with the issues of all orders.
 *
 * @module tests/components/organisms/IssuesTable
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import IssuesTable from '../../../src/lib/components/organisms/IssuesTable.svelte';
import { listedException } from '../../helpers/testData.js';

/** Tests for the issues with their assignee and follow-up status (US-CT-31). */
describe('IssuesTable', () => {
  it('US-CT-31 AC5: shows the order number, assignee and follow-up status of an issue', () => {
    render(IssuesTable, { props: { issues: [listedException({ assigned_to: 'Fiona', follow_up_status: 'IN_PROGRESS' })] } });

    expect(screen.getByRole('link', { name: 'G4U-2026-000123' })).toHaveAttribute('href', '/orders/a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21');
    expect(screen.getByRole('cell', { name: 'Fiona' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'In progress' })).toBeInTheDocument();
  });

  it('shows what is wrong, who is responsible and when it was reported', () => {
    render(IssuesTable, { props: { issues: [listedException()] } });

    expect(screen.getByText('Lost package · DHL')).toBeInTheDocument();
    expect(screen.getByText('Not scanned for three days')).toBeInTheDocument();
    expect(screen.getByRole('time')).toHaveAttribute('datetime', '2026-11-27T08:00:00.000Z');
  });

  it('US-CT-31 AC2: a new issue is Open, with a dash while nobody is assigned', () => {
    render(IssuesTable, { props: { issues: [listedException()] } });

    expect(screen.getByRole('cell', { name: 'Open' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '–' })).toBeInTheDocument();
  });

  it('says that there are no issues', () => {
    render(IssuesTable, { props: { issues: [] } });

    expect(screen.getByText('No issues')).toBeInTheDocument();
  });
});

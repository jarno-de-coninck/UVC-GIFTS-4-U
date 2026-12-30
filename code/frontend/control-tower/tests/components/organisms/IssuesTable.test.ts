/**
 * Component test for the table with the issues of all orders.
 *
 * @module tests/components/organisms/IssuesTable
 */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import IssuesTable from '../../../src/lib/components/organisms/IssuesTable.svelte';
import { listedException } from '../../helpers/testData.js';
import type { ListedException } from '../../../src/lib/types.js';

/** Renders the table with these issues. `save` stands in for the API; by default every change is saved. */
const renderTable = (issues: ListedException[], save = vi.fn().mockResolvedValue(true)) => ({
  save,
  ...render(IssuesTable, { props: { issues, save } })
});

/** The assignee field of the only issue. */
const assignee = () => screen.getByLabelText('Assigned to: Lost package of order G4U-2026-000123');
/** The follow-up status of the only issue. */
const followUp = () => screen.getByLabelText('Follow-up: Lost package of order G4U-2026-000123');

/** Tests for the issues with their assignee and follow-up status (US-CT-31). */
describe('IssuesTable', () => {
  it('US-CT-31 AC5: shows the order number, assignee and follow-up status of an issue', () => {
    renderTable([listedException({ assigned_to: 'Fiona', follow_up_status: 'IN_PROGRESS' })]);

    expect(screen.getByRole('link', { name: 'G4U-2026-000123' })).toHaveAttribute('href', '/orders/a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21');
    expect(assignee()).toHaveValue('Fiona');
    expect(followUp()).toHaveDisplayValue('In progress');
  });

  it('shows what is wrong, who is responsible and when it was reported', () => {
    renderTable([listedException()]);

    expect(screen.getByText('Lost package · DHL')).toBeInTheDocument();
    expect(screen.getByText('Not scanned for three days')).toBeInTheDocument();
    expect(screen.getByRole('time')).toHaveAttribute('datetime', '2026-11-27T08:00:00.000Z');
  });

  it('US-CT-31 AC2: a new issue is Open and not assigned', () => {
    renderTable([listedException()]);

    expect(followUp()).toHaveDisplayValue('Open');
    expect(assignee()).toHaveValue('');
  });

  it('US-CT-31 AC1: saves the person or partner the employee typed', async () => {
    const issue = listedException();
    const { save } = renderTable([issue]);

    await fireEvent.change(assignee(), { target: { value: 'Fiona' } });

    expect(save.mock.calls).toEqual([[issue, { assigned_to: 'Fiona' }]]);
  });

  it('US-CT-31 AC1: suggests the partners, and shows and saves a typed "printz" as PRINTZ', async () => {
    const issue = listedException({ assigned_to: 'PRINTZ' });
    const { save, container } = renderTable([issue]);
    const suggestions = [...container.querySelectorAll('datalist option')].map((option) => option.getAttribute('value'));
    expect(suggestions).toEqual(['Warehouse', 'PRINTZ', 'DHL', 'Hong Kong Novelty Goods']);
    expect(assignee()).toHaveAttribute('list', container.querySelector('datalist')!.id);

    await fireEvent.change(assignee(), { target: { value: 'printz' } });

    expect(save).toHaveBeenCalledWith(issue, { assigned_to: 'PRINTZ' });
    expect(assignee()).toHaveValue('PRINTZ');
  });

  it('removes the assignee when the field is emptied', async () => {
    const issue = listedException({ assigned_to: 'Fiona' });
    const { save } = renderTable([issue]);

    await fireEvent.change(assignee(), { target: { value: ' ' } });

    expect(save).toHaveBeenCalledWith(issue, { assigned_to: null });
  });

  it.each(['IN_PROGRESS', 'RESOLVED'])('US-CT-31 AC3, AC4: saves the follow-up status %s', async (status) => {
    const issue = listedException();
    const { save } = renderTable([issue]);

    await fireEvent.change(followUp(), { target: { value: status } });

    expect(save.mock.calls).toEqual([[issue, { follow_up_status: status }]]);
  });

  it('shows the saved values again when saving fails', async () => {
    renderTable([listedException({ assigned_to: 'Fiona' })], vi.fn().mockResolvedValue(false));

    await fireEvent.change(assignee(), { target: { value: 'DHL' } });
    await fireEvent.change(followUp(), { target: { value: 'RESOLVED' } });

    await vi.waitFor(() => expect(assignee()).toHaveValue('Fiona'));
    expect(followUp()).toHaveValue('OPEN');
  });

  it('keeps what the employee is typing when another employee assigns the same issue', async () => {
    const { rerender } = renderTable([listedException()]);
    await fireEvent.input(assignee(), { target: { value: 'Fio' } });

    await rerender({ issues: [listedException({ assigned_to: 'Sam' })] });
    expect(assignee()).toHaveValue('Fio');
    // Also when they type on after that
    await fireEvent.input(assignee(), { target: { value: 'Fiona' } });

    expect(assignee()).toHaveValue('Fiona');
  });

  it('shows the choice of another employee when the field is left with nothing to save', async () => {
    const { rerender } = renderTable([listedException()]);
    await fireEvent.input(assignee(), { target: { value: 'F' } });
    await fireEvent.input(assignee(), { target: { value: '' } });
    await rerender({ issues: [listedException({ assigned_to: 'Sam' })] });

    await fireEvent.blur(assignee());

    expect(assignee()).toHaveValue('Sam');
  });

  it('follows the other employees again after Enter saved the name, also without leaving the field', async () => {
    const { rerender } = renderTable([listedException()]);
    await fireEvent.input(assignee(), { target: { value: 'Fiona' } });
    await fireEvent.change(assignee());
    await rerender({ issues: [listedException({ assigned_to: 'Fiona' })] });

    await rerender({ issues: [listedException({ assigned_to: null })] });

    expect(assignee()).toHaveValue('');
  });

  it('says that there are no active issues', () => {
    renderTable([]);

    expect(screen.getByText('No active issues')).toBeInTheDocument();
  });
});

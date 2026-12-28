/**
 * Component tests for the Pagination molecule.
 *
 * @module tests/components/molecules/Pagination
 */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import Pagination from '../../../src/lib/components/molecules/Pagination.svelte';

/** Renders the pagination on this page of 25 orders, with callbacks the test can check. */
function renderPagination(page: number, total: number) {
  const props = { page, pageSize: 25 as const, total, onpagechange: vi.fn(), onpagesizechange: vi.fn() };
  render(Pagination, props);
  return props;
}

/** Tests for the Pagination molecule: the page size, the orders shown, and Previous and Next. */
describe('Pagination', () => {
  it('US-CT-01 AC1: shows which orders of the total are on the page', () => {
    renderPagination(2, 99);

    expect(screen.getByText('Orders 26–50 of 99')).toBeInTheDocument();
  });

  it('US-CT-01 AC1: shows the last page up to the total', () => {
    renderPagination(4, 99);

    expect(screen.getByText('Orders 76–99 of 99')).toBeInTheDocument();
  });

  it('US-CT-01 AC1: disables Previous on the first page', () => {
    renderPagination(1, 99);

    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
  });

  it('US-CT-01 AC1: disables Next on the last page, also when it is exactly full', () => {
    renderPagination(2, 50);

    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled();
  });

  it('disables both buttons and shows no range when there are no orders', () => {
    renderPagination(1, 0);

    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    expect(screen.queryByText(/^Orders \d/)).not.toBeInTheDocument();
  });

  it('US-CT-01 AC1: asks for the next and the previous page', async () => {
    const { onpagechange } = renderPagination(2, 99);

    await fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Previous' }));

    expect(onpagechange.mock.calls).toEqual([[3], [1]]);
  });

  it('US-CT-01 AC1: offers 25, 50 and 100 orders per page, with the current page size selected', () => {
    renderPagination(1, 99);

    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['25', '50', '100']);
    expect(screen.getByLabelText('Orders per page')).toHaveValue('25');
  });

  it('US-CT-01 AC1: asks for the chosen page size as a number', async () => {
    const { onpagesizechange } = renderPagination(1, 99);

    await fireEvent.change(screen.getByLabelText('Orders per page'), { target: { value: '50' } });

    expect(onpagesizechange).toHaveBeenCalledWith(50);
  });
});

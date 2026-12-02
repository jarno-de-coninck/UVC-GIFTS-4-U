import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import Page from '../../src/routes/+page.svelte';

describe('stock page', () => {
  it('shows the Stock heading and table headers', () => {
    render(Page);

    expect(screen.getByRole('heading', { name: 'Stock' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'SKU' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Reorder point' })).toBeInTheDocument();
  });
});

import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import Page from '../../src/routes/+page.svelte';

describe('restock orders page', () => {
  it('shows the Restock orders heading', () => {
    render(Page);

    expect(screen.getByRole('heading', { level: 1, name: 'Restock orders' })).toBeInTheDocument();
  });
});

import { render, screen, fireEvent } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import CategoryFilter from '../../../src/lib/components/molecules/CategoryFilter.svelte';

describe('CategoryFilter', () => {
  it('shows a button for all products and for every category', () => {
    render(CategoryFilter, { selected: 'all', onselect: vi.fn() });

    for (const name of ['All', 'Clothing', 'Drinkware', 'Home & living', 'Accessories']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
  });

  it('marks the selected category as pressed', () => {
    render(CategoryFilter, { selected: 'drinkware', onselect: vi.fn() });

    expect(screen.getByRole('button', { name: 'Drinkware' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('reports the category that is chosen', async () => {
    const onselect = vi.fn();
    render(CategoryFilter, { selected: 'all', onselect });

    await fireEvent.click(screen.getByRole('button', { name: 'Clothing' }));

    expect(onselect).toHaveBeenCalledWith('clothing');
  });
});

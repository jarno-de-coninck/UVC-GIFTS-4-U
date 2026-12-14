import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import AppHeader from '../../../src/lib/components/organisms/AppHeader.svelte';

describe('AppHeader', () => {
  it('shows the GIFTS 4 U logo, linking to the products', () => {
    render(AppHeader);

    expect(screen.getByRole('link', { name: 'GIFTS 4 U, home' })).toHaveAttribute('href', '/');
  });

  it('marks Products as the current page in the navigation', () => {
    render(AppHeader);

    const nav = screen.getByRole('navigation', { name: 'Primary' });

    expect(nav).toHaveTextContent('Products');
    expect(screen.getByRole('link', { name: 'Products' })).toHaveAttribute('aria-current', 'page');
  });
});

import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import AppHeader from '../../../src/lib/components/organisms/AppHeader.svelte';

describe('AppHeader', () => {
  it('shows the HK Export brand', () => {
    render(AppHeader);

    expect(screen.getByText('GIFTS-4-U')).toBeInTheDocument();
    expect(screen.getByText('HK EXPORT')).toBeInTheDocument();
  });

  it('marks Restock orders as the current page in the navigation', () => {
    render(AppHeader);

    const nav = screen.getByRole('navigation', { name: 'Primary' });
    expect(nav).toHaveTextContent('Restock orders');
    expect(screen.getByText('Restock orders')).toHaveAttribute('aria-current', 'page');
  });
});

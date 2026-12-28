import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import AppHeader from '../../../src/lib/components/organisms/AppHeader.svelte';

describe('AppHeader', () => {
  it('shows the PRINTZ brand', () => {
    render(AppHeader);

    expect(screen.getByText('GIFTS-4-U')).toBeInTheDocument();
    expect(screen.getByText('PRINTZ')).toBeInTheDocument();
  });

  it('marks Print queue as the current page in the navigation', () => {
    render(AppHeader);

    const nav = screen.getByRole('navigation', { name: 'Primary' });
    expect(nav).toHaveTextContent('Print queue');
    expect(screen.getByText('Print queue')).toHaveAttribute('aria-current', 'page');
  });
});

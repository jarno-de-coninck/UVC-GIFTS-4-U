import { render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi, afterEach } from 'vitest';

// The header reads the current route, which doesn't exist in a unit test
vi.mock('$app/state', () => import('../../pageState.svelte.js'));

import { page } from '../../pageState.svelte.js';
import AppHeader from '../../../src/lib/components/organisms/AppHeader.svelte';

describe('AppHeader', () => {
  afterEach(() => {
    page.route.id = '/';
  });

  it('shows the GIFTS 4 U logo, linking to the products', () => {
    render(AppHeader);

    expect(screen.getByRole('link', { name: 'GIFTS 4 U, home' })).toHaveAttribute('href', '/');
  });

  it.each(['/', '/products/[sku]'])('marks Products as the current page on %s', (route) => {
    page.route.id = route;

    render(AppHeader);

    const nav = screen.getByRole('navigation', { name: 'Primary' });

    expect(nav).toHaveTextContent('Products');
    expect(screen.getByRole('link', { name: 'Products' })).toHaveAttribute('aria-current', 'page');
  });

  it.each(['/cart', '/login', null])('does not mark Products as the current page on %s', (route) => {
    page.route.id = route;

    render(AppHeader);

    expect(screen.getByRole('link', { name: 'Products' })).not.toHaveAttribute('aria-current');
  });
});

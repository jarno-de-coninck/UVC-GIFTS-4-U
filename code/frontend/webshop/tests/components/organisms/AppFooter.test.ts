import { render, screen, within } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import AppFooter from '../../../src/lib/components/organisms/AppFooter.svelte';

describe('AppFooter', () => {
  it('shows the GIFTS 4 U logo, linking to the products', () => {
    render(AppFooter);

    const footer = screen.getByRole('contentinfo');

    expect(within(footer).getByRole('link', { name: 'GIFTS 4 U, home' })).toHaveAttribute('href', '/');
  });

  it('shows the footer items of the prototype, with Shop linking to the products', () => {
    render(AppFooter);

    const items = within(screen.getByRole('list', { name: 'Footer' })).getAllByRole('listitem');

    expect(items.map((item) => item.textContent?.replace('·', '').trim())).toEqual([
      'Shop',
      'Help',
      'Returns',
      'Contact',
      'About'
    ]);
    expect(screen.getByRole('link', { name: 'Shop' })).toHaveAttribute('href', '/');
  });

  it('only links to pages that exist', () => {
    render(AppFooter);

    expect(screen.queryByRole('link', { name: /Help|Returns|Contact|About/ })).not.toBeInTheDocument();
  });
});

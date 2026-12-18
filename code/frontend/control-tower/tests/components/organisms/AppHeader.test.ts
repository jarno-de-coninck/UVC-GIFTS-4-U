/**
 * Component test for the header with the nav to every page.
 *
 * @module tests/components/organisms/AppHeader
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import AppHeader from '../../../src/lib/components/organisms/AppHeader.svelte';

/** Tests for the header of every page. */
describe('AppHeader', () => {
  it('US-CT-34 AC1: links to the Orders and Insights pages', () => {
    render(AppHeader, { props: { path: '/' } });

    expect(screen.getByRole('link', { name: 'Orders' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Insights' })).toHaveAttribute('href', '/insights');
  });

  it('US-CT-27: links to the Notifications page', () => {
    render(AppHeader, { props: { path: '/' } });

    expect(screen.getByRole('link', { name: 'Notifications' })).toHaveAttribute('href', '/notifications');
  });

  it.each([
    ['/', 'Orders'],
    ['/orders/abc', 'Orders'],
    ['/insights', 'Insights'],
    ['/notifications', 'Notifications']
  ])('marks the link of the current page %s as %s', (path, current) => {
    render(AppHeader, { props: { path } });

    expect(screen.getByRole('link', { current: 'page' })).toHaveTextContent(current);
  });
});

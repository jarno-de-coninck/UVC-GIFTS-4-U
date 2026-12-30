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

  it('US-CT-31 AC5: links to the Issues page', () => {
    render(AppHeader, { props: { path: '/' } });

    expect(screen.getByRole('link', { name: 'Issues' })).toHaveAttribute('href', '/issues');
  });

  it('US-CT-27 AC5: shows the number of unread notifications next to Notifications only', () => {
    render(AppHeader, { props: { path: '/', unread: 3 } });

    expect(screen.getByRole('link', { name: 'Notifications 3 unread' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Orders' })).toBeInTheDocument();
  });

  it('US-CT-27 AC5: shows no number when every notification is read', () => {
    render(AppHeader, { props: { path: '/', unread: 0 } });

    expect(screen.getByRole('link', { name: 'Notifications' })).toBeInTheDocument();
  });

  it.each([
    ['/', 'Orders'],
    ['/orders/abc', 'Orders'],
    ['/issues', 'Issues'],
    ['/insights', 'Insights'],
    ['/notifications', 'Notifications']
  ])('marks the link of the current page %s as %s', (path, current) => {
    render(AppHeader, { props: { path } });

    expect(screen.getByRole('link', { current: 'page' })).toHaveTextContent(current);
  });
});

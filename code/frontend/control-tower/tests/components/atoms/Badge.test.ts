/**
 * Component tests for the Badge atom.
 *
 * @module tests/components/atoms/Badge
 */
import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import Badge from '../../../src/lib/components/atoms/Badge.svelte';

/** Tests for the Badge atom: a label with an optional icon. */
describe('Badge', () => {
  it('shows its label', () => {
    render(Badge, { props: { label: 'B2B' } });

    expect(screen.getByText('B2B')).toBeInTheDocument();
  });

  it('shows no icon when none is given', () => {
    const { container } = render(Badge, { props: { label: 'B2B' } });

    expect(container.querySelector('.material-icons')).toBeNull();
  });

  it('hides its icon from screen readers, because the label carries the meaning', () => {
    const { container } = render(Badge, { props: { label: 'Priority', icon: 'star' } });

    expect(container.querySelector('.material-icons')).toHaveAttribute('aria-hidden', 'true');
  });

  it('US-CT-22 AC3: has the yellow background of a risk with tone "warning"', () => {
    render(Badge, { props: { label: 'Stock risk', icon: 'warning', tone: 'warning' } });

    expect(screen.getByText('Stock risk').parentElement).toHaveClass('bg-yellow', 'border-ink');
  });

  it('has a blue icon with tone "good"', () => {
    render(Badge, { props: { label: 'On target', icon: 'check_circle', tone: 'good' } });

    expect(screen.getByText('On target').parentElement).toHaveClass('[&_.material-icons]:text-blue', 'border-ink');
  });

  it('has no yellow background with the default tone', () => {
    render(Badge, { props: { label: 'B2B' } });

    expect(screen.getByText('B2B').parentElement).not.toHaveClass('bg-yellow');
  });

  it('stays on one line by default, so a status in a table cell never breaks', () => {
    render(Badge, { props: { label: 'In transit' } });

    expect(screen.getByText('In transit').parentElement).toHaveClass('whitespace-nowrap');
  });

  it('may wrap with wrap, so a long reason of a partner stays inside a narrow card', () => {
    render(Badge, { props: { label: 'Container held for inspection at Port of Rotterdam', wrap: true } });

    const badge = screen.getByText('Container held for inspection at Port of Rotterdam').parentElement;
    expect(badge).toHaveClass('whitespace-normal');
    expect(badge).not.toHaveClass('whitespace-nowrap');
  });
});

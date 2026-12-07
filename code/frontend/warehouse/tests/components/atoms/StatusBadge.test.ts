import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import StatusBadge from '../../../src/lib/components/atoms/StatusBadge.svelte';

describe('StatusBadge', () => {
  it('renders In stock for ok status', () => {
    render(StatusBadge, { status: 'ok' });

    expect(screen.getByText('In stock')).toBeInTheDocument();
  });

  it('renders Low stock for low status', () => {
    render(StatusBadge, { status: 'low' });

    expect(screen.getByText('Low stock')).toBeInTheDocument();
  });

  it('renders Out of stock for out status', () => {
    render(StatusBadge, { status: 'out' });

    expect(screen.getByText('Out of stock')).toBeInTheDocument();
  });
});

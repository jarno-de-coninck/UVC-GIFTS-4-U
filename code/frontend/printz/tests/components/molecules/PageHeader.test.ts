import { render, screen } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import PageHeader from '../../../src/lib/components/molecules/PageHeader.svelte';

describe('PageHeader', () => {
  it('shows the title as the page heading', () => {
    render(PageHeader, { title: 'Print queue' });

    expect(screen.getByRole('heading', { level: 1, name: 'Print queue' })).toBeInTheDocument();
  });

  it('shows the subtitle when one is given', () => {
    render(PageHeader, { title: 'Print queue', subtitle: 'B2B orders first' });

    expect(screen.getByText('B2B orders first')).toBeInTheDocument();
  });

  it('shows no subtitle when none is given', () => {
    const { container } = render(PageHeader, { title: 'Print queue' });

    expect(container.querySelector('p')).not.toBeInTheDocument();
  });
});

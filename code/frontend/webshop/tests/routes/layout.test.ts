import { render, screen, within } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, it, expect } from 'vitest';
import Layout from '../../src/routes/+layout.svelte';

/** A page inside the layout; the layout is the same for every route. */
const page = createRawSnippet(() => ({ render: () => '<h1>Some page</h1>' }));

describe('layout', () => {
  it('shows the same header and footer around every page (US-WS-22 AC1)', () => {
    render(Layout, { props: { children: page, data: {}, params: {} } as never });

    const header = screen.getByRole('banner');
    const footer = screen.getByRole('contentinfo');

    expect(screen.getByRole('main')).toHaveTextContent('Some page');
    expect(within(header).getByRole('link', { name: 'GIFTS 4 U, home' })).toBeInTheDocument();
    expect(within(footer).getByRole('link', { name: 'GIFTS 4 U, home' })).toBeInTheDocument();
    // The footer comes after the page
    expect(screen.getByRole('main').compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('uses one and the same logo in the header and the footer', () => {
    render(Layout, { props: { children: page, data: {}, params: {} } as never });

    const [inHeader, inFooter] = screen.getAllByRole('link', { name: 'GIFTS 4 U, home' });

    expect(inHeader.outerHTML).toBe(inFooter.outerHTML);
  });
});

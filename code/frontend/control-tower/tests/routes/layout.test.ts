/**
 * Component test for the layout around every page: the menu with the number of unread notifications (US-CT-27 AC5).
 *
 * The calls to the API are mocked, so the test doesn't need the API gateway.
 *
 * @module tests/routes/layout
 */
import { render, screen } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Layout from '../../src/routes/+layout.svelte';
import { fetchUnreadCount } from '../../src/lib/api.js';

/** The live stream of the mocked API: the test sends an update or checks that the layout closed it. */
const live = vi.hoisted(() => ({ sendUpdate: () => {}, close: vi.fn() }));

vi.mock('../../src/lib/api.js', () => ({
  fetchUnreadCount: vi.fn(),
  subscribeToOrders: vi.fn((onChange: () => void) => {
    live.sendUpdate = onChange;
    return live.close;
  })
}));

// The layout only reads the path of the current page
vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/insights') } }));

/** Renders the layout around a small page. */
const renderLayout = () =>
  render(Layout, { props: { params: {}, data: {}, children: createRawSnippet(() => ({ render: () => '<p>The page</p>' })) } });

/** Waits for the menu link with this number of unread notifications. */
const findUnread = (count: number) => screen.findByRole('link', { name: `Notifications ${count} unread` });

/** Waits until every finished load is on screen. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

/** Tests for the layout of every page. */
describe('layout', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(fetchUnreadCount).mockResolvedValue(2);
  });

  it('US-CT-27 AC5: shows the number of unread notifications in the menu, on a page that is not about notifications', async () => {
    renderLayout();

    expect(await findUnread(2)).toBeInTheDocument();
    expect(screen.getByRole('link', { current: 'page' })).toHaveTextContent('Insights');
    expect(screen.getByText('The page')).toBeInTheDocument();
  });

  it('US-CT-27 AC5: shows the new number after a live update, without a reload', async () => {
    renderLayout();
    await findUnread(2);
    vi.mocked(fetchUnreadCount).mockResolvedValue(3);

    live.sendUpdate();

    expect(await findUnread(3)).toBeInTheDocument();
  });

  it('keeps the newest number when an older load finishes last', async () => {
    let finishOlderLoad: (count: number) => void = () => {};
    renderLayout();
    await findUnread(2);
    vi.mocked(fetchUnreadCount)
      .mockReturnValueOnce(new Promise((resolve) => (finishOlderLoad = resolve)))
      .mockResolvedValueOnce(4);

    live.sendUpdate();
    live.sendUpdate();
    await findUnread(4);
    finishOlderLoad(3);
    await settle();

    expect(await findUnread(4)).toBeInTheDocument();
  });

  it('keeps the last number when a load fails', async () => {
    renderLayout();
    await findUnread(2);
    vi.mocked(fetchUnreadCount).mockRejectedValue(new Error('Could not load the number of unread notifications (500)'));

    live.sendUpdate();
    await settle();

    expect(await findUnread(2)).toBeInTheDocument();
  });

  it('stops listening when the Control Tower is closed', () => {
    const { unmount } = renderLayout();

    unmount();

    expect(live.close).toHaveBeenCalled();
  });
});

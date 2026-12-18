/**
 * Component test for the Notifications page.
 *
 * The calls to the API are mocked, so the test doesn't need the API gateway.
 *
 * @module tests/routes/notifications/notificationsPage
 */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import NotificationsPage from '../../../src/routes/notifications/+page.svelte';
import { fetchNotifications, markNotificationRead } from '../../../src/lib/api.js';
import { notification } from '../../helpers/testData.js';
import type { Notification, Page } from '../../../src/lib/types.js';

/** The live stream of the mocked API: the test sends an update or checks that the page closed it. */
const live = vi.hoisted(() => ({ sendUpdate: () => {}, close: vi.fn() }));

vi.mock('../../../src/lib/api.js', () => ({
  fetchNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  subscribeToOrders: vi.fn((onChange: () => void) => {
    live.sendUpdate = onChange;
    return live.close;
  })
}));

/** A page of the list with one notification about this order, out of 60 notifications. */
const pageWith = (orderNumber: string, overrides: Partial<Page<Notification>> = {}): Page<Notification> => ({
  data: [notification({ order_number: orderNumber })],
  page: 1,
  page_size: 25,
  total: 60,
  ...overrides
});

/** Waits until every finished load is on screen. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

/** Clicks the notification; without following the link, because jsdom has no navigation. */
const clickNotification = async () => {
  const link = await screen.findByRole('link');
  link.addEventListener('click', (event) => event.preventDefault());
  await fireEvent.click(link);
};

/** Tests for the Notifications page (US-CT-27). */
describe('notifications page', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(fetchNotifications).mockResolvedValue(pageWith('G4U-1'));
  });

  it('shows the notifications it loaded, and nothing about an empty list before that', async () => {
    render(NotificationsPage);

    expect(screen.getByRole('heading', { name: 'Notifications' })).toBeInTheDocument();
    expect(screen.queryByText('No notifications')).not.toBeInTheDocument();
    expect(await screen.findByText('G4U-1')).toBeInTheDocument();
  });

  it('US-CT-27 AC1: shows a new notification after a live update, without a reload', async () => {
    render(NotificationsPage);
    await screen.findByText('G4U-1');
    vi.mocked(fetchNotifications).mockResolvedValue(pageWith('G4U-2'));

    live.sendUpdate();

    expect(await screen.findByText('G4U-2')).toBeInTheDocument();
  });

  it('keeps the newest list when an older load finishes last', async () => {
    let finishOlderLoad: (list: Page<Notification>) => void = () => {};
    render(NotificationsPage);
    await screen.findByText('G4U-1');
    vi.mocked(fetchNotifications)
      .mockReturnValueOnce(new Promise((resolve) => (finishOlderLoad = resolve)))
      .mockResolvedValueOnce(pageWith('G4U-3'));

    live.sendUpdate();
    live.sendUpdate();
    await screen.findByText('G4U-3');
    finishOlderLoad(pageWith('G4U-2'));
    await settle();

    expect(screen.getByText('G4U-3')).toBeInTheDocument();
  });

  it('keeps the last list when a load fails', async () => {
    render(NotificationsPage);
    await screen.findByText('G4U-1');
    vi.mocked(fetchNotifications).mockRejectedValue(new Error('Could not load the notifications (500)'));

    live.sendUpdate();
    await settle();

    expect(screen.getByText('G4U-1')).toBeInTheDocument();
  });

  it('shows the next page, and stays on it after a live update', async () => {
    render(NotificationsPage);
    await screen.findByText('Notifications 1–25 of 60');
    vi.mocked(fetchNotifications).mockResolvedValue(pageWith('G4U-26', { page: 2 }));

    await fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Notifications 26–50 of 60')).toBeInTheDocument();
    live.sendUpdate();

    expect(vi.mocked(fetchNotifications).mock.calls).toEqual([
      [1, 25],
      [2, 25],
      [2, 25]
    ]);
  });

  it('starts on the first page again with another page size', async () => {
    vi.mocked(fetchNotifications).mockResolvedValue(pageWith('G4U-26', { page: 2 }));
    render(NotificationsPage);
    await screen.findByText('G4U-26');
    await fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    await fireEvent.change(screen.getByLabelText('Notifications per page'), { target: { value: '50' } });

    expect(fetchNotifications).toHaveBeenLastCalledWith(1, 50);
  });

  it('shows the same page and page size again after going back from an order', async () => {
    const left = render(NotificationsPage);
    await screen.findByText('G4U-1');
    await fireEvent.change(screen.getByLabelText('Notifications per page'), { target: { value: '50' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    const saved = left.component.snapshot.capture();
    left.unmount();

    // SvelteKit gives the saved place to the new page
    vi.mocked(fetchNotifications).mockImplementation(async (page = 1) => pageWith(`G4U-page-${page}`, { page }));
    const { component } = render(NotificationsPage);
    component.snapshot.restore(saved);

    expect(await screen.findByText('G4U-page-2')).toBeInTheDocument();
    expect(fetchNotifications).toHaveBeenLastCalledWith(2, 50);
  });

  it('US-CT-27 AC6: marks a new notification as read when it is clicked', async () => {
    render(NotificationsPage);

    await clickNotification();

    expect(vi.mocked(markNotificationRead).mock.calls).toEqual([[notification().notification_id]]);
  });

  it('does not mark a notification again that is already read', async () => {
    vi.mocked(fetchNotifications).mockResolvedValue(pageWith('G4U-1', { data: [notification({ is_read: true })] }));
    render(NotificationsPage);

    await clickNotification();

    expect(markNotificationRead).not.toHaveBeenCalled();
  });

  it('keeps working when marking as read fails', async () => {
    vi.mocked(markNotificationRead).mockRejectedValue(new Error('Could not mark the notification as read (500)'));
    render(NotificationsPage);

    // An error that is not handled would fail the test run
    await clickNotification();
    await settle();

    expect(screen.getByText('New')).toBeInTheDocument();
  });

  it('closes the live stream when the page is left', () => {
    const { unmount } = render(NotificationsPage);

    unmount();

    expect(live.close).toHaveBeenCalled();
  });
});

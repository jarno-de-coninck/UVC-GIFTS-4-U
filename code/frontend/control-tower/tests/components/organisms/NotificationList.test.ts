/**
 * Component tests for the list of notifications.
 *
 * @module tests/components/organisms/NotificationList
 */
import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, it, expect, vi } from 'vitest';
import NotificationList from '../../../src/lib/components/organisms/NotificationList.svelte';
import { notification } from '../../helpers/testData.js';

/** Tests for the list of the Notifications page. */
describe('NotificationList', () => {
  it('US-CT-27 AC2, AC3, AC4: says which order it is about, what the reason is and who is responsible', () => {
    render(NotificationList, { props: { notifications: [notification()], onopen: vi.fn() } });

    const link = screen.getByRole('link');
    expect(link).toHaveTextContent('G4U-2026-000123');
    expect(link).toHaveTextContent('Lost package · DHL');
    expect(link).toHaveTextContent('Not scanned for three days');
    expect(link).toHaveTextContent('29 Nov, 10:00');
  });

  it('keeps the order of the API and marks only the unread notification as new', () => {
    const notifications = [
      notification({ notification_id: '1', order_number: 'G4U-1', is_read: true }),
      notification({ notification_id: '2', order_number: 'G4U-2', is_read: false })
    ];
    render(NotificationList, { props: { notifications, onopen: vi.fn() } });

    const [read, unread] = screen.getAllByRole('listitem');
    expect(read).toHaveTextContent('G4U-1');
    expect(read).not.toHaveTextContent('New');
    expect(unread).toHaveTextContent('G4U-2');
    expect(unread).toHaveTextContent('New');
  });

  it('US-CT-27 AC6: links to the order, and a click tells which notification is opened', async () => {
    const onopen = vi.fn();
    const clicked = notification({ order_id: 'order-1' });
    render(NotificationList, { props: { notifications: [clicked], onopen } });

    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', '/orders/order-1');
    // jsdom can't follow a link, so it would warn
    link.addEventListener('click', (event) => event.preventDefault());
    await fireEvent.click(link);

    expect(onopen.mock.calls).toEqual([[clicked]]);
  });

  it('US-CT-27 AC6: a middle click opens the order in a new tab too, but a right click does not', async () => {
    const onopen = vi.fn();
    render(NotificationList, { props: { notifications: [notification()], onopen } });

    await fireEvent(screen.getByRole('link'), new MouseEvent('auxclick', { button: 2 }));
    expect(onopen).not.toHaveBeenCalled();

    await fireEvent(screen.getByRole('link'), new MouseEvent('auxclick', { button: 1 }));
    expect(onopen).toHaveBeenCalledTimes(1);
  });

  it('says so when there are no notifications', () => {
    render(NotificationList, { props: { notifications: [], onopen: vi.fn() } });

    expect(screen.getByText('No notifications')).toBeInTheDocument();
  });
});

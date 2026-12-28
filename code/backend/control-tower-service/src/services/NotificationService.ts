/**
 * Reading the notifications and marking them as read for the REST API (US-CT-27).
 *
 * @module services/NotificationService
 */
import { prisma } from '../lib/prisma.js';
import { NotFoundError } from '../lib/errors.js';
import { notifyOrdersChanged } from '../lib/live.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Notification, NotificationFilters, Page, Pagination } from '../types/index.js';

const responsiblePartner = { select: { name: true } };

/** What is loaded with every notification: its order and the issue it is about, each with its responsible partner. */
const include = {
  order: { select: { orderNumber: true, responsiblePartner } },
  exception: { select: { exceptionType: true, responsiblePartner } },
} satisfies Prisma.NotificationInclude;

/**
 * Maps a database row to the Notification resource of the API spec, in snake_case.
 * A lead time alert has no issue: then the partner that has to act next on the order is responsible (US-CT-29).
 */
const toNotification = ({ order, exception, ...notification }: Prisma.NotificationGetPayload<{ include: typeof include }>): Notification => ({
  notification_id: notification.notificationId,
  order_id: notification.orderId,
  order_number: order.orderNumber,
  exception_type: exception?.exceptionType ?? null,
  message: notification.message,
  responsible_partner: (exception ?? order).responsiblePartner?.name ?? null,
  is_read: notification.isRead,
  sent_at: notification.sentAt.toISOString(),
});

/** Reads the notifications and changes whether they are read. */
export class NotificationService {
  /**
   * One page of the notifications, newest first. The id keeps every page the same when two are made at the same moment.
   *
   * @param pagination - Which page, and how many notifications per page.
   * @param filters - Only the read or the unread notifications; `total` then counts only those.
   */
  async listNotifications({ page, pageSize }: Pagination, { isRead }: NotificationFilters = {}): Promise<Page<Notification>> {
    const where = { isRead };
    // One transaction, so the page and the total come from the same moment
    const [notifications, total] = await prisma.$transaction([
      prisma.notification.findMany({
        where,
        include,
        orderBy: [{ sentAt: 'desc' }, { notificationId: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.notification.count({ where }),
    ]);
    return { data: notifications.map(toNotification), page, page_size: pageSize, total };
  }

  /**
   * Marks a notification as read or unread, and tells every open page, so the number of unread ones is right everywhere.
   *
   * @param notificationId - The id of the notification.
   * @param isRead - True marks it as read, false as unread.
   * @throws {NotFoundError} When the notification does not exist.
   */
  async setRead(notificationId: string, isRead: boolean): Promise<Notification> {
    const current = await prisma.notification.findUnique({ where: { notificationId }, include });
    if (!current) throw new NotFoundError(`Notification ${notificationId} not found.`);
    // Nothing changes, so no open page has to reload
    if (current.isRead === isRead) return toNotification(current);
    const notification = await prisma.notification.update({ where: { notificationId }, data: { isRead }, include });
    notifyOrdersChanged();
    return toNotification(notification);
  }
}

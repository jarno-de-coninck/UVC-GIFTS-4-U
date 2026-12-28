/**
 * Routes for /notifications (products/api-specification.md, Control Tower).
 *
 * Routes only translate HTTP to service calls; the logic lives in {@link NotificationService}.
 *
 * @module routes/notifications
 */
import { Router } from 'express';
import { notificationService } from '../services/index.js';
import { parsePagination } from '../lib/pagination.js';
import { parseNotificationFilters, parseNotificationRequest } from '../lib/notificationRequest.js';

/** Router mounted at `/notifications`. */
export const notificationsRouter = Router();

/**
 * `GET /notifications` - one page of the notifications about issues on orders, newest first (US-CT-27).
 * `?is_read=false` shows only the unread ones; its `total` is the number of unread notifications.
 *
 * @example
 * // Request
 * GET /notifications?is_read=false&page=1&page_size=25
 * // Response 200
 * { "data": [{ "notification_id": "0c9d…", "order_id": "a3b1e6d0-…", "order_number": "G4U-2026-000123", "exception_type": "CUSTOMS_DELAY", "message": "Stuck in customs", "responsible_partner": "DHL", "is_read": false, "sent_at": "2026-12-18T14:00:00.000Z" }], "page": 1, "page_size": 25, "total": 1 }
 * // Response 400
 * { "error": { "code": "VALIDATION_FAILED", "message": "is_read must be true or false." } }
 */
notificationsRouter.get('/', async (req, res) => {
  res.json(await notificationService.listNotifications(parsePagination(req.query), parseNotificationFilters(req.query)));
});

/**
 * `PATCH /notifications/:notificationId` - marks a notification as read or unread (US-CT-27 AC6).
 *
 * @example
 * // Request
 * PATCH /notifications/0c9d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e2f
 * { "is_read": true }
 * // Response 200
 * { "notification_id": "0c9d…", "order_number": "G4U-2026-000123", "is_read": true }
 * // Response 400
 * { "error": { "code": "VALIDATION_FAILED", "message": "is_read: Invalid input: expected boolean, received string" } }
 * // Response 404
 * { "error": { "code": "NOT_FOUND", "message": "Notification … not found." } }
 */
notificationsRouter.patch('/:notificationId', async (req, res) => {
  const { is_read } = parseNotificationRequest(req.body);
  res.json(await notificationService.setRead(req.params.notificationId, is_read));
});

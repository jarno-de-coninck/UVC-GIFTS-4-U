/** Calls to the Control Tower API, through the API gateway. */
import { ConflictError } from './errors';
import type { Partner } from './partners';
import type { ActionRequest, OrderEvent, Page, RestockOverview, StockItem, StockTrend, TrackedOrder } from './types';
// Its own line, so it doesn't touch the import above that other branches also change
import type { Kpi, PartnerPerformance, PartnerProblem } from './types';
import type { Notification } from './types';
import type { Period } from './types';
import type { ExceptionChange, ListedException } from './types';
import type { FollowUpStatus } from './exceptions';

const API_URL = `${import.meta.env.VITE_API_URL ?? 'http://localhost:3000'}/api/control-tower`;

/**
 * One page of the open orders for the overview, with the total of all pages (US-CT-01 AC1).
 *
 * @param status - Only the orders with this status; '' for all open orders.
 * @param page - The page number, counted from 1.
 * @param pageSize - How many orders one page has.
 */
export async function fetchOrders(
  status: TrackedOrder['current_status'] | '' = '',
  page = 1,
  pageSize = 25
): Promise<Page<TrackedOrder>> {
  const query = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
  if (status) query.set('status', status);
  const res = await fetch(`${API_URL}/orders?${query}`);
  if (!res.ok) throw new Error(`Could not load the orders (${res.status})`);
  return res.json();
}

/** One order for its detail page, or null when the Control Tower doesn't know it (US-CT-21 AC7). */
export async function fetchOrder(orderId: string): Promise<TrackedOrder | null> {
  const res = await fetch(`${API_URL}/orders/${orderId}`);
  // Only a 404 means an unknown order: any other error is thrown, so it is never shown as "Order not found"
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Could not load the order (${res.status})`);
  return res.json();
}

/**
 * All events of one order for its timeline, oldest first.
 * The API returns them in pages, so this loads page after page until it has every event.
 */
export async function fetchOrderEvents(orderId: string): Promise<OrderEvent[]> {
  const events: OrderEvent[] = [];
  for (let page = 1; ; page++) {
    const res = await fetch(`${API_URL}/orders/${orderId}/events?page=${page}`);
    if (!res.ok) throw new Error(`Could not load the events of the order (${res.status})`);
    const body: { data: OrderEvent[]; total: number } = await res.json();
    events.push(...body.data);
    // An empty page also stops, so a total that changed while loading can never loop forever
    if (events.length >= body.total || body.data.length === 0) return events;
  }
}

/** How long to wait before opening a new stream after the browser gave up, as long as its own retry. */
const RETRY_MS = 3000;

/** Everything that listens for changed orders: the menu on every page, and the page itself. */
const listeners = new Set<() => void>();
/** Closes the stream the listeners share. */
let closeStream = () => {};

/**
 * Calls `onChange` every time an order changed, and once after the connection was down.
 * All listeners share one stream, because a browser opens at most 6 connections to the same server, over all its tabs.
 *
 * @returns A function that stops listening; the last listener also closes the stream.
 */
export function subscribeToOrders(onChange: () => void): () => void {
  listeners.add(onChange);
  if (listeners.size === 1) closeStream = openStream(() => listeners.forEach((listener) => listener()));
  return () => {
    listeners.delete(onChange);
    if (listeners.size === 0) closeStream();
  };
}

/**
 * Calls `onChange` for every Server-Sent Event of `GET /orders/stream`.
 * EventSource reconnects by itself when the connection drops, but gives up on an HTTP error; then a new stream is opened.
 * Once the stream is back after an error, `onChange` is called once too, for the changes in between.
 *
 * @returns A function that closes the stream.
 */
function openStream(onChange: () => void): () => void {
  let stream: EventSource;
  let retry: ReturnType<typeof setTimeout> | undefined;
  // After an error, changes during the gap were never sent: load once more when the stream is back
  let missedChanges = false;
  const connect = () => {
    stream = new EventSource(`${API_URL}/orders/stream`);
    // Without the message: callers only need to know that something changed, and a page would take it as an argument
    stream.onmessage = () => onChange();
    stream.onopen = () => {
      if (missedChanges) onChange();
      missedChanges = false;
    };
    stream.onerror = () => {
      missedChanges = true;
      // On an HTTP error, such as the gateway's 502 while the Control Tower restarts, EventSource gives up for good
      if (stream.readyState === EventSource.CLOSED) retry = setTimeout(connect, RETRY_MS);
    };
  };
  connect();
  return () => {
    clearTimeout(retry);
    stream.close();
  };
}

/**
 * Asks a partner to act, such as a reprint at the warehouse. The API saves the request and sends it through the message broker.
 *
 * @throws {ConflictError} With the API's message when the action is not possible in the current state, e.g. the order is already delivered.
 * @throws When the API refuses the request for another reason.
 */
export async function requestAction(request: ActionRequest): Promise<void> {
  const res = await fetch(`${API_URL}/actions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request)
  });
  if (res.status === 409) throw new ConflictError((await res.json()).error.message);
  if (!res.ok) throw new Error(`Could not send the request (${res.status})`);
}

/**
 * Changes the priority of an order (US-CT-16). The API saves it and tells the Warehouse and PRINTZ through the message broker.
 *
 * @returns The order with its new priority.
 * @throws {ConflictError} With the API's message when the order is already delivered.
 * @throws When the API refuses the change for another reason, e.g. the order is not known.
 */
export async function setPriority(orderId: string, isPriority: boolean): Promise<TrackedOrder> {
  const res = await fetch(`${API_URL}/orders/${orderId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ is_priority: isPriority })
  });
  if (res.status === 409) throw new ConflictError((await res.json()).error.message);
  if (!res.ok) throw new Error(`Could not change the priority (${res.status})`);
  return res.json();
}

/**
 * Saves the employee's note on an order, replacing the previous one (US-CT-21 AC8). An empty note clears it.
 *
 * @returns The order with its saved note.
 * @throws When the API refuses the note, e.g. the order is not known.
 */
export async function saveNotes(orderId: string, notes: string): Promise<TrackedOrder> {
  const res = await fetch(`${API_URL}/orders/${orderId}/notes`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ notes })
  });
  if (!res.ok) throw new Error(`Could not save the note (${res.status})`);
  return res.json();
}

/**
 * Flags an order with an issue (US-CT-25). The API saves the flag and emails the issue.
 *
 * @param partner - The partner that has to solve the issue.
 * @returns The flagged order.
 * @throws {ConflictError} With the API's message when the order is already flagged.
 * @throws When the API refuses the flag for another reason, e.g. the order is not known.
 */
export async function flagOrder(orderId: string, issue: string, partner: Partner): Promise<TrackedOrder> {
  const res = await fetch(`${API_URL}/orders/${orderId}/flag`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ issue, responsible_partner: partner })
  });
  if (res.status === 409) throw new ConflictError((await res.json()).error.message);
  if (!res.ok) throw new Error(`Could not flag the order (${res.status})`);
  return res.json();
}

/**
 * Removes the flag of an order (US-CT-25 AC5). No email is sent.
 *
 * @returns The order without its flag.
 * @throws When the API refuses it, e.g. the order is not known.
 */
export async function unflagOrder(orderId: string): Promise<TrackedOrder> {
  const res = await fetch(`${API_URL}/orders/${orderId}/flag`, { method: 'DELETE' });
  if (!res.ok) throw new Error(`Could not remove the flag (${res.status})`);
  return res.json();
}

/**
 * Emails a message about an order to a partner (US-CT-32).
 *
 * @throws When the message is not sent, e.g. because the mail server is down.
 */
export async function sendMessage(orderId: string, recipient: Partner, message: string): Promise<void> {
  const res = await fetch(`${API_URL}/orders/${orderId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ recipient, body: message })
  });
  if (!res.ok) throw new Error(`Could not send the message (${res.status})`);
}

/**
 * The numbers per week of a period, oldest first, for the Insights page.
 *
 * @param period - The weeks to show (US-CT-34 AC3).
 * @param sku - Also the stock level of this SKU per week (US-CT-34 AC2); '' for only the orders.
 */
export async function fetchTrends(period: Period, sku = ''): Promise<StockTrend[]> {
  const query = new URLSearchParams({ ...period, ...(sku && { sku }) });
  const res = await fetch(`${API_URL}/trends?${query}`);
  if (!res.ok) throw new Error(`Could not load the trends (${res.status})`);
  return (await res.json()).data;
}

/** The KPIs of a period, for the KPI overview of the Insights page (US-CT-35, US-CT-34 AC3). */
export async function fetchKpis(period: Period): Promise<Kpi[]> {
  const res = await fetch(`${API_URL}/kpis?${new URLSearchParams(period)}`);
  if (!res.ok) throw new Error(`Could not load the KPIs (${res.status})`);
  return (await res.json()).data;
}

/** The delays and errors per company in a period, for the Insights page (US-CT-36). */
export async function fetchPartnerPerformance(period: Period): Promise<PartnerPerformance[]> {
  const res = await fetch(`${API_URL}/partner-performance?${new URLSearchParams(period)}`);
  if (!res.ok) throw new Error(`Could not load the delays and errors per company (${res.status})`);
  return (await res.json()).data;
}

/** The delays and errors of one company in a period, newest first (US-CT-36 AC4). */
export async function fetchPartnerProblems(partner: Partner, period: Period): Promise<PartnerProblem[]> {
  const res = await fetch(`${API_URL}/partner-performance/${partner}/problems?${new URLSearchParams(period)}`);
  if (!res.ok) throw new Error(`Could not load the delays and errors of ${partner} (${res.status})`);
  return (await res.json()).data;
}

/**
 * One page of the notifications, newest first, for the Notifications page (US-CT-27).
 *
 * @param page - The page number, counted from 1.
 * @param pageSize - How many notifications one page has.
 */
export async function fetchNotifications(page = 1, pageSize = 25): Promise<Page<Notification>> {
  const res = await fetch(`${API_URL}/notifications?page=${page}&page_size=${pageSize}`);
  if (!res.ok) throw new Error(`Could not load the notifications (${res.status})`);
  return res.json();
}

/** How many notifications are unread, for the menu (US-CT-27 AC5). The total counts all of them, so one per page is enough. */
export async function fetchUnreadCount(): Promise<number> {
  const res = await fetch(`${API_URL}/notifications?is_read=false&page_size=1`);
  if (!res.ok) throw new Error(`Could not load the number of unread notifications (${res.status})`);
  return (await res.json()).total;
}

/**
 * Marks a notification as read (US-CT-27 AC6). The API tells every open page about it.
 *
 * @throws When the API refuses the change, e.g. the notification is not known.
 */
export async function markNotificationRead(notificationId: string): Promise<void> {
  const res = await fetch(`${API_URL}/notifications/${notificationId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ is_read: true })
  });
  if (!res.ok) throw new Error(`Could not mark the notification as read (${res.status})`);
}

/**
 * One page of the issues of all orders, newest first, for the Issues page (US-CT-31 AC5).
 *
 * @param followUp - Only the issues with this follow-up status; '' for all active issues: every issue that is not resolved.
 * @param page - The page number, counted from 1.
 * @param pageSize - How many issues one page has.
 */
export async function fetchExceptions(followUp: FollowUpStatus | '' = '', page = 1, pageSize = 25): Promise<Page<ListedException>> {
  const query = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
    follow_up_status: followUp || 'OPEN,IN_PROGRESS'
  });
  // The issues of a delivered order that needs nothing anymore are not active, as in the KPI of open issues
  if (followUp !== 'RESOLVED') query.set('open_orders', 'true');
  const res = await fetch(`${API_URL}/exceptions?${query}`);
  if (!res.ok) throw new Error(`Could not load the issues (${res.status})`);
  return res.json();
}

/**
 * Assigns an issue or changes its follow-up status (US-CT-31). The API tells every open page about it.
 *
 * @throws When the API refuses the change, e.g. the issue is not known.
 */
export async function updateException(exceptionId: string, change: ExceptionChange): Promise<void> {
  const res = await fetch(`${API_URL}/exceptions/${exceptionId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(change)
  });
  if (!res.ok) throw new Error(`Could not change the issue (${res.status})`);
}

/** The page size of {@link fetchStock}: more than the 24 SKUs there are, so every SKU is in one page. */
const STOCK_PAGE_SIZE = 100;

/** The last known stock of every SKU, for the stock card of the overview and the SKU select of the Insights page. */
export async function fetchStock(): Promise<StockItem[]> {
  const res = await fetch(`${API_URL}/stock?page_size=${STOCK_PAGE_SIZE}`);
  if (!res.ok) throw new Error(`Could not load the stock (${res.status})`);
  return (await res.json()).data;
}

/** The open restock orders at Hong Kong Novelty Goods, the first to arrive first, for the restock card of the overview. */
export async function fetchRestockOrders(): Promise<RestockOverview[]> {
  const res = await fetch(`${API_URL}/restock-orders`);
  if (!res.ok) throw new Error(`Could not load the restock orders (${res.status})`);
  return (await res.json()).data;
}

/**
 * All open orders that wait for stock of this SKU, for the stock card.
 * The API returns them in pages, so this loads page after page until it has every order.
 */
export async function fetchAffectedOrders(sku: string): Promise<TrackedOrder[]> {
  const orders: TrackedOrder[] = [];
  for (let page = 1; ; page++) {
    const res = await fetch(`${API_URL}/stock/${encodeURIComponent(sku)}/affected-orders?page=${page}`);
    if (!res.ok) throw new Error(`Could not load the affected orders (${res.status})`);
    const body: { data: TrackedOrder[]; total: number } = await res.json();
    orders.push(...body.data);
    // An empty page also stops, so a total that changed while loading can never loop forever
    if (orders.length >= body.total || body.data.length === 0) return orders;
  }
}

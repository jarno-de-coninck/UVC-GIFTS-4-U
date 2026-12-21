/**
 * Unit tests for the calls to the Control Tower API. `fetch` is mocked, so they don't need the API gateway.
 *
 * @module tests/lib/api
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { fetchOrderEvents, fetchTrends, requestAction } from '../../src/lib/api.js';
import { ConflictError } from '../../src/lib/errors.js';
import { orderEvent } from '../helpers/testData.js';
// Its own line, so it doesn't touch the import above that other branches also change
import { fetchOrders } from '../../src/lib/api.js';
import { fetchAffectedOrders } from '../../src/lib/api.js';
import { order } from '../helpers/testData.js';
import { subscribeToOrders } from '../../src/lib/api.js';
import { fetchOrder } from '../../src/lib/api.js';
import { setPriority } from '../../src/lib/api.js';
import { fetchKpis, fetchPartnerPerformance, fetchPartnerProblems } from '../../src/lib/api.js';
import { partnerProblem } from '../helpers/testData.js';
import { fetchStock } from '../../src/lib/api.js';
import { flagOrder, saveNotes, sendMessage, unflagOrder } from '../../src/lib/api.js';
import { fetchNotifications, fetchUnreadCount, markNotificationRead } from '../../src/lib/api.js';
import { notification } from '../helpers/testData.js';
import { fetchExceptions, updateException } from '../../src/lib/api.js';
import { listedException } from '../helpers/testData.js';

/** A successful response of a list endpoint, in the list format of the API spec. */
const page = (data: unknown[], total: number) => new Response(JSON.stringify({ data, page: 1, page_size: 25, total }));

/**
 * Stands in for the browser's EventSource: the test opens the connection, sends a message or an error,
 * or checks that it was closed.
 */
class FakeEventSource {
  static readonly CONNECTING = 0;
  static readonly CLOSED = 2;
  /** Every stream the code under test opened, oldest first. */
  static opened: FakeEventSource[] = [];
  /** The stream the code under test opened last. */
  static get last() {
    return FakeEventSource.opened.at(-1)!;
  }
  readyState = FakeEventSource.CONNECTING;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  close = vi.fn();

  constructor(readonly url: string) {
    FakeEventSource.opened.push(this);
  }

  /** An error, as the browser reports it: CONNECTING when it reconnects by itself, CLOSED when it gives up. */
  fail(readyState: number) {
    this.readyState = readyState;
    this.onerror?.();
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  FakeEventSource.opened = [];
});

/** Tests for the live updates of the orders (US-CT-02). */
describe('subscribeToOrders', () => {
  /** Stops the listeners of the last test: they share one stream, so the next test must open its own. */
  let stopListening: (() => void)[] = [];
  const listen = (onChange: () => void) => stopListening.push(subscribeToOrders(onChange));

  afterEach(() => {
    stopListening.forEach((stop) => stop());
    stopListening = [];
  });

  it('US-CT-27 AC5: shares one connection between the menu and the page, until both stop listening', () => {
    vi.stubGlobal('EventSource', FakeEventSource);
    const menu = vi.fn();
    const page = vi.fn();
    const closeMenu = subscribeToOrders(menu);
    const closePage = subscribeToOrders(page);

    FakeEventSource.last.onmessage?.(new MessageEvent('message'));
    expect(FakeEventSource.opened).toHaveLength(1);
    expect(menu).toHaveBeenCalledTimes(1);
    expect(page).toHaveBeenCalledTimes(1);

    // Another page opens: the menu keeps listening over the same connection
    closePage();
    FakeEventSource.last.onmessage?.(new MessageEvent('message'));
    expect(FakeEventSource.last.close).not.toHaveBeenCalled();
    expect(menu).toHaveBeenCalledTimes(2);
    expect(page).toHaveBeenCalledTimes(1);

    closeMenu();
    expect(FakeEventSource.last.close).toHaveBeenCalled();
  });

  it('calls back for every change the API sends', () => {
    vi.stubGlobal('EventSource', FakeEventSource);
    const onChange = vi.fn();
    listen(onChange);

    FakeEventSource.last.onmessage?.(new MessageEvent('message'));
    FakeEventSource.last.onmessage?.(new MessageEvent('message'));

    expect(onChange).toHaveBeenCalledTimes(2);
    expect(FakeEventSource.last.url).toMatch(/\/orders\/stream$/);
  });

  it('calls back without the message, so it is never taken as an argument, e.g. as a page number', () => {
    vi.stubGlobal('EventSource', FakeEventSource);
    const onChange = vi.fn();
    listen(onChange);

    FakeEventSource.last.onmessage?.(new MessageEvent('message', { data: '{"order_id":"abc"}' }));

    expect(onChange).toHaveBeenCalledWith();
  });

  it('does not call back when the connection opens the first time, because the page loads by itself', () => {
    vi.stubGlobal('EventSource', FakeEventSource);
    const onChange = vi.fn();
    listen(onChange);

    FakeEventSource.last.onopen?.();

    expect(onChange).not.toHaveBeenCalled();
  });

  it('calls back once after a reconnect, so changes made while the connection was down still show up', () => {
    vi.stubGlobal('EventSource', FakeEventSource);
    const onChange = vi.fn();
    listen(onChange);
    FakeEventSource.last.onopen?.();

    // The connection dropped: EventSource opens the same connection again by itself
    FakeEventSource.last.fail(FakeEventSource.CONNECTING);
    FakeEventSource.last.onopen?.();

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(FakeEventSource.opened).toHaveLength(1);
  });

  it('opens a new connection 3 seconds after the browser gave up, and calls back once it is open', () => {
    vi.useFakeTimers();
    vi.stubGlobal('EventSource', FakeEventSource);
    const onChange = vi.fn();
    listen(onChange);
    FakeEventSource.last.onopen?.();

    // The gateway answers 502 while the Control Tower restarts: EventSource closes for good
    FakeEventSource.last.fail(FakeEventSource.CLOSED);
    vi.advanceTimersByTime(2999);
    expect(FakeEventSource.opened).toHaveLength(1);
    vi.advanceTimersByTime(1);
    FakeEventSource.last.onopen?.();

    expect(FakeEventSource.opened).toHaveLength(2);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('opens no new connection when the page stops listening while it waits', () => {
    vi.useFakeTimers();
    vi.stubGlobal('EventSource', FakeEventSource);
    const close = subscribeToOrders(vi.fn());
    FakeEventSource.last.fail(FakeEventSource.CLOSED);

    close();
    vi.advanceTimersByTime(3000);

    expect(FakeEventSource.opened).toHaveLength(1);
  });

  it('closes the connection when the page stops listening', () => {
    vi.stubGlobal('EventSource', FakeEventSource);
    const close = subscribeToOrders(vi.fn());

    close();

    expect(FakeEventSource.last.close).toHaveBeenCalled();
  });
});

/** Tests for loading the open orders of the overview. */
describe('fetchOrders', () => {
  it('loads all open orders when no status is chosen', async () => {
    const fetchMock = vi.fn().mockResolvedValue(page([], 0));
    vi.stubGlobal('fetch', fetchMock);

    await fetchOrders();

    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/orders\?page=1&page_size=25$/));
  });

  it('US-CT-13 AC1: asks the API for the orders of the chosen status', async () => {
    const fetchMock = vi.fn().mockResolvedValue(page([], 0));
    vi.stubGlobal('fetch', fetchMock);

    await fetchOrders('IN_TRANSIT');

    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/orders\?page=1&page_size=25&status=IN_TRANSIT$/));
  });

  it('US-CT-01 AC1: asks the API for the chosen page with the chosen page size', async () => {
    const fetchMock = vi.fn().mockResolvedValue(page([], 0));
    vi.stubGlobal('fetch', fetchMock);

    await fetchOrders('', 3, 50);

    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/orders\?page=3&page_size=50$/));
  });

  it('US-CT-01 AC1: returns the orders of the page with the total of all pages', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(page([order()], 99)));

    const result = await fetchOrders();

    expect(result.data).toEqual([order()]);
    expect(result.total).toBe(99);
  });

  it('throws when the API fails, so the overview keeps its last orders', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 500 })));

    await expect(fetchOrders()).rejects.toThrow('Could not load the orders (500)');
  });
});

/** Tests for loading one order for its detail page. */
describe('fetchOrder', () => {
  it('returns the order from GET /orders/:orderId', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(order({ order_id: 'abc' }))));
    vi.stubGlobal('fetch', fetchMock);

    expect(await fetchOrder('abc')).toEqual(order({ order_id: 'abc' }));
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/orders\/abc$/));
  });

  it('US-CT-21 AC7: returns null for an order the API does not know', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })));

    expect(await fetchOrder('unknown')).toBeNull();
  });

  it('US-CT-21 AC7: throws for any other error, so it is never shown as an unknown order', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 500 })));

    await expect(fetchOrder('abc')).rejects.toThrow('Could not load the order (500)');
  });
});

/** Tests for loading the timeline of an order. */
describe('fetchOrderEvents', () => {
  it('US-CT-21 AC2: loads every page, so no event of a long timeline is missing', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(page([orderEvent({ event_id: '1' }), orderEvent({ event_id: '2' })], 3))
      .mockResolvedValueOnce(page([orderEvent({ event_id: '3' })], 3));
    vi.stubGlobal('fetch', fetchMock);

    const events = await fetchOrderEvents('abc');

    expect(events.map((event) => event.event_id)).toEqual(['1', '2', '3']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenLastCalledWith(expect.stringContaining('/orders/abc/events?page=2'));
  });

  it('stops at an empty page, even when the total says there are more', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(page([orderEvent()], 5)).mockResolvedValueOnce(page([], 5));
    vi.stubGlobal('fetch', fetchMock);

    expect(await fetchOrderEvents('abc')).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('throws when the API answers with an error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })));

    await expect(fetchOrderEvents('abc')).rejects.toThrow('Could not load the events of the order (404)');
  });
});

/** The period the Insights tests ask for. */
const period = { from: '2026-09-07', to: '2026-11-29' };

/** Tests for loading the trends of the Insights page. */
describe('fetchTrends', () => {
  it('US-CT-34 AC1: returns the weeks from GET /trends', async () => {
    const weeks = [{ week_start_date: '2026-11-23', order_count: 5 }];
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: weeks })));
    vi.stubGlobal('fetch', fetchMock);

    expect(await fetchTrends(period)).toEqual(weeks);
  });

  it('US-CT-34 AC3: asks for the weeks of the chosen period', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [] })));
    vi.stubGlobal('fetch', fetchMock);

    await fetchTrends(period);

    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/trends\?from=2026-09-07&to=2026-11-29$/));
  });

  it('US-CT-34 AC2: asks for every SKU in one page, more than the default 25, so the SKU select misses none', async () => {
    const fetchMock = vi.fn().mockResolvedValue(page([], 0));
    vi.stubGlobal('fetch', fetchMock);

    await fetchStock();

    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/stock\?page_size=100$/));
  });

  it('US-CT-34 AC2: asks for the stock level of the chosen SKU', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [] })));
    vi.stubGlobal('fetch', fetchMock);

    await fetchTrends(period, 'MUG-WHT-330ML-001');

    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/trends\?from=2026-09-07&to=2026-11-29&sku=MUG-WHT-330ML-001$/));
  });

  it('throws when the API answers with an error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 500 })));

    await expect(fetchTrends(period)).rejects.toThrow('Could not load the trends (500)');
  });
});

/** Tests for loading the orders that wait for a short SKU (US-CT-23). */
describe('fetchAffectedOrders', () => {
  it('AC1: loads every page of the affected orders of the SKU', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(page([order({ order_id: '1' }), order({ order_id: '2' })], 3))
      .mockResolvedValueOnce(page([order({ order_id: '3' })], 3));
    vi.stubGlobal('fetch', fetchMock);

    const orders = await fetchAffectedOrders('MUG-WHT-330ML-001');

    expect(orders.map((affected) => affected.order_id)).toEqual(['1', '2', '3']);
    expect(fetchMock).toHaveBeenLastCalledWith(expect.stringContaining('/stock/MUG-WHT-330ML-001/affected-orders?page=2'));
  });

  it('encodes the SKU, so a character like / cannot change the path', async () => {
    const fetchMock = vi.fn().mockResolvedValue(page([], 0));
    vi.stubGlobal('fetch', fetchMock);

    await fetchAffectedOrders('MUG/WHT');

    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/stock/MUG%2FWHT/affected-orders'));
  });

  it('throws when the API answers with an error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 500 })));

    await expect(fetchAffectedOrders('MUG-WHT-330ML-001')).rejects.toThrow('Could not load the affected orders (500)');
  });
});

/** Tests for sending an action to a partner. */
describe('requestAction', () => {
  const reprint = {
    action_type: 'REPRINT',
    order_id: 'order-1',
    order_item_id: 'item-1',
    quantity: 1,
    reason: 'Misprint'
  } as const;

  it('US-CT-30 AC1: posts the reprint request as JSON to /actions', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    vi.stubGlobal('fetch', fetchMock);

    await requestAction(reprint);

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/actions'),
      expect.objectContaining({ method: 'POST', body: JSON.stringify(reprint) })
    );
  });

  it('throws when the API refuses the request', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 400 })));

    await expect(requestAction(reprint)).rejects.toThrow('Could not send the request (400)');
  });

  it('throws a ConflictError with the message of the API when the action is not possible in the current state', async () => {
    const body = { error: { code: 'CONFLICT', message: 'Order G4U-2026-000123 is not on its way to the customer.' } };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status: 409 })));

    await expect(requestAction(reprint)).rejects.toEqual(new ConflictError(body.error.message));
  });
});

/** Tests for changing the priority of an order. */
describe('setPriority', () => {
  it('US-CT-16 AC1: patches the order with the new priority and returns the order the API saved', async () => {
    const saved = order({ order_id: 'order-1', is_priority: true });
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(saved)));
    vi.stubGlobal('fetch', fetchMock);

    expect(await setPriority('order-1', true)).toEqual(saved);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/orders\/order-1$/),
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ is_priority: true }) })
    );
  });

  it('throws when the API refuses the change', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })));

    await expect(setPriority('order-1', true)).rejects.toThrow('Could not change the priority (404)');
  });

  it('throws a ConflictError with the message of the API when the order is already delivered', async () => {
    const body = { error: { code: 'CONFLICT', message: 'Order G4U-2026-000123 is already delivered.' } };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status: 409 })));

    await expect(setPriority('order-1', true)).rejects.toEqual(new ConflictError(body.error.message));
  });
});

/** Tests for saving the employee's note on an order (US-CT-21 AC8). */
describe('saveNotes', () => {
  it('AC8: puts the note on the order and returns the order the API saved', async () => {
    const saved = order({ order_id: 'order-1', notes: 'Customer called about the colour' });
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(saved)));
    vi.stubGlobal('fetch', fetchMock);

    expect(await saveNotes('order-1', 'Customer called about the colour')).toEqual(saved);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/orders\/order-1\/notes$/),
      expect.objectContaining({ method: 'PUT', body: JSON.stringify({ notes: 'Customer called about the colour' }) })
    );
  });

  it('throws when the API refuses the note', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })));

    await expect(saveNotes('order-1', 'A note')).rejects.toThrow('Could not save the note (404)');
  });
});

/** Tests for loading the notifications (US-CT-27). */
describe('fetchNotifications', () => {
  it('asks for the page and returns it with the total', async () => {
    const fetchMock = vi.fn().mockResolvedValue(page([notification()], 60));
    vi.stubGlobal('fetch', fetchMock);

    expect(await fetchNotifications(2, 50)).toMatchObject({ data: [notification()], total: 60 });
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/notifications\?page=2&page_size=50$/));
  });

  it('throws when the API answers with an error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 500 })));

    await expect(fetchNotifications()).rejects.toThrow('Could not load the notifications (500)');
  });
});

/** Tests for the number of unread notifications in the menu (US-CT-27 AC5). */
describe('fetchUnreadCount', () => {
  it('AC5: returns the total of the unread notifications, not how many are on the page', async () => {
    const fetchMock = vi.fn().mockResolvedValue(page([notification()], 12));
    vi.stubGlobal('fetch', fetchMock);

    expect(await fetchUnreadCount()).toBe(12);
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/notifications\?is_read=false&page_size=1$/));
  });

  it('throws when the API answers with an error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 500 })));

    await expect(fetchUnreadCount()).rejects.toThrow('Could not load the number of unread notifications (500)');
  });
});

/** Tests for marking a notification as read (US-CT-27 AC6). */
describe('markNotificationRead', () => {
  it('AC6: sends is_read for that notification', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(notification({ is_read: true }))));
    vi.stubGlobal('fetch', fetchMock);

    await markNotificationRead('notification-1');

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/notifications\/notification-1$/),
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ is_read: true }) })
    );
  });

  it('throws when the API refuses the change', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })));

    await expect(markNotificationRead('notification-1')).rejects.toThrow('Could not mark the notification as read (404)');
  });
});

/** Tests for loading the issues of all orders (US-CT-31). */
describe('fetchExceptions', () => {
  it('AC5: asks for the page with the follow-up status and returns it with the total', async () => {
    const fetchMock = vi.fn().mockResolvedValue(page([listedException()], 60));
    vi.stubGlobal('fetch', fetchMock);

    expect(await fetchExceptions('OPEN', 2, 50)).toMatchObject({ data: [listedException()], total: 60 });
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/exceptions\?page=2&page_size=50&follow_up_status=OPEN&open_orders=true$/));
  });

  it('AC5: asks for the resolved issues of every order, also the delivered ones', async () => {
    const fetchMock = vi.fn().mockResolvedValue(page([], 0));
    vi.stubGlobal('fetch', fetchMock);

    await fetchExceptions('RESOLVED');

    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/exceptions\?page=1&page_size=25&follow_up_status=RESOLVED$/));
  });

  it('AC5: asks for every issue that is not resolved without a follow-up status', async () => {
    const fetchMock = vi.fn().mockResolvedValue(page([], 0));
    vi.stubGlobal('fetch', fetchMock);

    await fetchExceptions();

    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/exceptions\?page=1&page_size=25&follow_up_status=OPEN%2CIN_PROGRESS&open_orders=true$/));
  });

  it('throws when the API answers with an error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 500 })));

    await expect(fetchExceptions()).rejects.toThrow('Could not load the issues (500)');
  });
});

/** Tests for assigning an issue and changing its follow-up status (US-CT-31). */
describe('updateException', () => {
  it('AC1, AC3: sends only what changed for that issue', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(listedException())));
    vi.stubGlobal('fetch', fetchMock);

    await updateException('issue-1', { assigned_to: 'Fiona' });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/exceptions\/issue-1$/),
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ assigned_to: 'Fiona' }) })
    );
  });

  it('throws when the API refuses the change', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })));

    await expect(updateException('issue-1', { follow_up_status: 'RESOLVED' })).rejects.toThrow('Could not change the issue (404)');
  });
});

/** Tests for flagging an order and removing the flag (US-CT-25). */
describe('flagOrder and unflagOrder', () => {
  it('AC1: posts the issue and the responsible partner, and returns the flagged order', async () => {
    const saved = order({ order_id: 'order-1', is_flagged: true });
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(saved)));
    vi.stubGlobal('fetch', fetchMock);

    expect(await flagOrder('order-1', 'Wrong logo', 'PRINTZ')).toEqual(saved);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/orders\/order-1\/flag$/),
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ issue: 'Wrong logo', responsible_partner: 'PRINTZ' }) })
    );
  });

  it('throws a ConflictError with the message of the API when the order is already flagged', async () => {
    const body = { error: { code: 'CONFLICT', message: 'Order G4U-2026-000123 is already flagged.' } };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status: 409 })));

    await expect(flagOrder('order-1', 'Wrong logo', 'PRINTZ')).rejects.toEqual(new ConflictError(body.error.message));
  });

  it('AC5: deletes the flag and returns the order without it', async () => {
    const saved = order({ order_id: 'order-1' });
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(saved)));
    vi.stubGlobal('fetch', fetchMock);

    expect(await unflagOrder('order-1')).toEqual(saved);
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/orders\/order-1\/flag$/), { method: 'DELETE' });
  });

  it('throws when the API refuses the request', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));

    await expect(flagOrder('order-1', 'Wrong logo', 'PRINTZ')).rejects.toThrow('Could not flag the order (404)');
    await expect(unflagOrder('order-1')).rejects.toThrow('Could not remove the flag (404)');
  });
});

/** Tests for sending a message about an order to a partner (US-CT-32). */
describe('sendMessage', () => {
  it('US-CT-32 AC1: posts the partner and the message', async () => {
    // 202 without a body, as the API answers
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    vi.stubGlobal('fetch', fetchMock);

    await sendMessage('order-1', 'DHL', 'Can you deliver before Friday?');

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/orders\/order-1\/messages$/),
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ recipient: 'DHL', body: 'Can you deliver before Friday?' }) })
    );
  });

  it('throws when the message is not sent', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 500 })));

    await expect(sendMessage('order-1', 'DHL', 'Hello')).rejects.toThrow('Could not send the message (500)');
  });
});

/** Tests for loading the KPI overview of the Insights page. */
describe('fetchKpis', () => {
  it('US-CT-35 AC1: returns the KPIs from GET /kpis', async () => {
    const kpis = [{ name: 'ON_TIME_PERCENTAGE', value: 91.7, status: 'WARNING' }];
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: kpis })));
    vi.stubGlobal('fetch', fetchMock);

    expect(await fetchKpis(period)).toEqual(kpis);
  });

  it('US-CT-34 AC3: asks for the KPIs of the chosen period', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [] })));
    vi.stubGlobal('fetch', fetchMock);

    await fetchKpis(period);

    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/kpis\?from=2026-09-07&to=2026-11-29$/));
  });

  it('throws when the API answers with an error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 500 })));

    await expect(fetchKpis(period)).rejects.toThrow('Could not load the KPIs (500)');
  });
});

/** Tests for loading the delays and errors per company of the Insights page. */
describe('fetchPartnerPerformance', () => {
  it('US-CT-36 AC1: returns the delays and errors per company of the chosen period', async () => {
    const performance = [{ partner: 'DHL', delays: 4, errors: 7 }];
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: performance })));
    vi.stubGlobal('fetch', fetchMock);

    expect(await fetchPartnerPerformance(period)).toEqual(performance);
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/partner-performance\?from=2026-09-07&to=2026-11-29$/));
  });

  it('throws when the API answers with an error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 500 })));

    await expect(fetchPartnerPerformance(period)).rejects.toThrow('Could not load the delays and errors per company (500)');
  });
});

/** Tests for loading the delays and errors of one company. */
describe('fetchPartnerProblems', () => {
  it('US-CT-36 AC4: returns the delays and errors of the company in the chosen period', async () => {
    const problems = [partnerProblem()];
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: problems })));
    vi.stubGlobal('fetch', fetchMock);

    expect(await fetchPartnerProblems('DHL', period)).toEqual(problems);
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/partner-performance\/DHL\/problems\?from=2026-09-07&to=2026-11-29$/));
  });

  it('throws when the API answers with an error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 500 })));

    await expect(fetchPartnerProblems('DHL', period)).rejects.toThrow('Could not load the delays and errors of DHL (500)');
  });
});

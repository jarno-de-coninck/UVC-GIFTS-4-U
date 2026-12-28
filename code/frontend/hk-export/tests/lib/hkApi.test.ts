import { describe, it, expect, vi, afterEach } from 'vitest';
import { delayRestockOrder, dispatchRestockOrder, fetchRestockOrders, getHkApiBase, subscribeToRestockOrders } from '../../src/lib/api/hkApi.js';
import { RefusedError } from '../../src/lib/errors.js';
import { restockOrder } from '../helpers/testData.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fetchRestockOrders', () => {
  it('reads GET /restock-orders and returns its data', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: [restockOrder()], page: 1, page_size: 25, total: 1 }))
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchRestockOrders('http://localhost:3000/api/hk-export')).resolves.toEqual([restockOrder()]);
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/hk-export/restock-orders');
  });

  it('throws when the API answers with an error status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 502 })));

    await expect(fetchRestockOrders()).rejects.toThrow('Could not load the restock orders (502)');
  });
});

describe('dispatchRestockOrder', () => {
  const ID = 'aaaaaaaa-1111-4111-8111-111111111111';

  it('sends POST /restock-orders/{id}/dispatch with the quantity and returns the updated order', async () => {
    const dispatched = restockOrder({ status: 'DISPATCHED', quantity_dispatched: 50 });
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(dispatched)));
    vi.stubGlobal('fetch', fetchMock);

    await expect(dispatchRestockOrder(ID, 50, 'http://localhost:3000/api/hk-export')).resolves.toEqual(dispatched);
    expect(fetchMock).toHaveBeenCalledWith(`http://localhost:3000/api/hk-export/restock-orders/${ID}/dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quantity_dispatched: 50 })
    });
  });

  it.each([
    [404, 'NOT_FOUND', `Restock order ${ID} does not exist`],
    [409, 'CONFLICT', `Restock order ${ID} is already fully dispatched`],
    [422, 'BUSINESS_RULE_VIOLATED', 'You can dispatch at most 30 items.']
  ])("throws a RefusedError with the API's message when HK refuses with %i", async (status, code, message) => {
    const refusal = { error: { code, message } };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(refusal), { status })));

    await expect(dispatchRestockOrder(ID, 50)).rejects.toEqual(new RefusedError(message));
  });

  it("throws a plain error, not the gateway's technical message, when HK is down", async () => {
    const unavailable = { error: { code: 'UNAVAILABLE', message: 'hk-export-service is unavailable' } };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(unavailable), { status: 502 })));

    const error = await dispatchRestockOrder(ID, 50).catch((caught: unknown) => caught);

    expect(error).not.toBeInstanceOf(RefusedError);
    expect(error).toEqual(new Error('Could not dispatch the restock order (502)'));
  });
});

describe('delayRestockOrder', () => {
  const ID = 'aaaaaaaa-1111-4111-8111-111111111111';
  const DELAY = { reason: 'Production running late', problem_dimension: 'TIME', delay_days: 3 } as const;

  it('sends POST /restock-orders/{id}/scenarios/delay with the delay and returns the updated order', async () => {
    const delayed = restockOrder({ expected_delivery_date: '2026-12-19T10:00:00.000Z' });
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(delayed), { status: 202 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(delayRestockOrder(ID, DELAY, 'http://localhost:3000/api/hk-export')).resolves.toEqual(delayed);
    expect(fetchMock).toHaveBeenCalledWith(`http://localhost:3000/api/hk-export/restock-orders/${ID}/scenarios/delay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Production running late', problem_dimension: 'TIME', delay_days: 3 })
    });
  });

  it.each([
    [404, 'NOT_FOUND', `Restock order ${ID} does not exist`],
    [409, 'CONFLICT', `Restock order ${ID} is already fully dispatched and cannot be delayed`]
  ])("throws a RefusedError with the API's message when HK refuses with %i", async (status, code, message) => {
    const refusal = { error: { code, message } };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(refusal), { status })));

    await expect(delayRestockOrder(ID, DELAY)).rejects.toEqual(new RefusedError(message));
  });

  it("throws a plain error, not the gateway's technical message, when HK is down", async () => {
    const unavailable = { error: { code: 'UNAVAILABLE', message: 'hk-export-service is unavailable' } };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(unavailable), { status: 502 })));

    const error = await delayRestockOrder(ID, DELAY).catch((caught: unknown) => caught);

    expect(error).not.toBeInstanceOf(RefusedError);
    expect(error).toEqual(new Error('Could not delay the restock order (502)'));
  });
});

describe('subscribeToRestockOrders', () => {
  /** A fake EventSource, because jsdom has none: it remembers the last stream that was opened. */
  class FakeEventSource {
    static last: FakeEventSource;
    onmessage: (() => void) | null = null;
    close = vi.fn();
    constructor(readonly url: string) {
      FakeEventSource.last = this;
    }
  }

  it('opens GET /restock-orders/stream and calls onChange on every message', () => {
    vi.stubGlobal('EventSource', FakeEventSource);
    const onChange = vi.fn();

    subscribeToRestockOrders(onChange, 'http://localhost:3000/api/hk-export');
    FakeEventSource.last.onmessage?.();

    expect(FakeEventSource.last.url).toBe('http://localhost:3000/api/hk-export/restock-orders/stream');
    expect(onChange).toHaveBeenCalledOnce();
  });

  it('returns a function that closes the stream', () => {
    vi.stubGlobal('EventSource', FakeEventSource);

    const close = subscribeToRestockOrders(() => {});
    close();

    expect(FakeEventSource.last.close).toHaveBeenCalled();
  });
});

describe('hkApi', () => {
  it('defaults to the HK Export API gateway path', () => {
    expect(getHkApiBase()).toBe('/api/hk-export');
  });

  it('uses a configured base URL', () => {
    expect(getHkApiBase('http://localhost:4006')).toBe('http://localhost:4006');
  });

  it('removes trailing slashes from the base URL', () => {
    expect(getHkApiBase('http://localhost:3000/api/hk-export//')).toBe('http://localhost:3000/api/hk-export');
  });
});

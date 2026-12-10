import { describe, it, expect, vi, afterEach } from 'vitest';
import { fetchRestockOrders, getHkApiBase, subscribeToRestockOrders } from '../../src/lib/api/hkApi.js';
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

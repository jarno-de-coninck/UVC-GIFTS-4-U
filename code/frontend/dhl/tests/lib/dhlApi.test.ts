/**
 * Tests for the calls to the DHL API, with a mocked `fetch` and `EventSource`.
 *
 * @module tests/lib/dhlApi
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { fetchShipments, getDhlApiBase, subscribeToShipments } from '../../src/lib/api/dhlApi.js';
import { shipment } from '../helpers/testData.js';

const BASE = 'http://localhost:3000/api/dhl';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Tests for the base URL of the DHL API. */
describe('getDhlApiBase', () => {
  it('uses the gateway path of dhl-service by default', () => {
    expect(getDhlApiBase()).toBe('/api/dhl');
  });

  it('removes slashes at the end of a configured URL', () => {
    expect(getDhlApiBase(`${BASE}//`)).toBe(BASE);
  });
});

/** Tests for loading the shipments. */
describe('fetchShipments', () => {
  it('reads the newest shipments from GET /shipments', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [shipment()], page: 1, page_size: 100, total: 1 })));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchShipments(BASE)).resolves.toEqual([shipment()]);
    expect(fetchMock).toHaveBeenCalledWith(`${BASE}/shipments?page_size=100`);
  });

  it('throws when the API answers with an error status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 502 })));

    await expect(fetchShipments()).rejects.toThrow('Could not load the shipments (502)');
  });
});

/** Tests for the live stream. */
describe('subscribeToShipments', () => {
  it('calls onChange for every message of the stream, until it is closed', () => {
    const stream = { url: '', onmessage: () => {}, close: vi.fn() };
    vi.stubGlobal(
      'EventSource',
      class {
        constructor(url: string) {
          stream.url = url;
          return stream;
        }
      }
    );
    const onChange = vi.fn();

    const close = subscribeToShipments(onChange, BASE);
    stream.onmessage();
    close();

    expect(stream.url).toBe(`${BASE}/shipments/stream`);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(stream.close).toHaveBeenCalled();
  });
});

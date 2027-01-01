import { describe, it, expect, vi, afterEach } from 'vitest';
import { fetchPrintQueue, getPrintzApiBase, subscribeToPrintJobs } from '../../src/lib/api/printzApi.js';
import { printJob } from '../helpers/testData.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('printzApi', () => {
  it('defaults to the PRINTZ API gateway path', () => {
    expect(getPrintzApiBase()).toBe('/api/printz');
  });

  it('uses a configured base URL', () => {
    expect(getPrintzApiBase('http://localhost:4004')).toBe('http://localhost:4004');
  });

  it('removes trailing slashes from the base URL', () => {
    expect(getPrintzApiBase('http://localhost:3000/api/printz//')).toBe('http://localhost:3000/api/printz');
  });
});

describe('fetchPrintQueue', () => {
  it('reads GET /print-jobs with a page that fits the whole queue and returns its data', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [printJob()], page: 1, page_size: 100, total: 1 })));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchPrintQueue('http://localhost:3000/api/printz')).resolves.toEqual([printJob()]);
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/printz/print-jobs?page_size=100');
  });

  it('US-PZ-07 AC3: calls the PRINTZ API through the gateway by default', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [] })));
    vi.stubGlobal('fetch', fetchMock);

    await fetchPrintQueue();

    expect(fetchMock).toHaveBeenCalledWith('/api/printz/print-jobs?page_size=100');
  });

  it('throws when the API answers with an error status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 502 })));

    await expect(fetchPrintQueue()).rejects.toThrow('Could not load the print queue (502)');
  });
});

describe('subscribeToPrintJobs', () => {
  /** A fake EventSource that records its URL, so the test can send a message and check that it was closed. */
  class FakeEventSource {
    static last: FakeEventSource;
    onmessage: (() => void) | null = null;
    close = vi.fn();
    constructor(public url: string) {
      FakeEventSource.last = this;
    }
  }

  it('listens to GET /print-jobs/stream and calls onChange for every message', () => {
    vi.stubGlobal('EventSource', FakeEventSource);
    const onChange = vi.fn();

    subscribeToPrintJobs(onChange, 'http://localhost:3000/api/printz');
    FakeEventSource.last.onmessage?.();

    expect(FakeEventSource.last.url).toBe('http://localhost:3000/api/printz/print-jobs/stream');
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('returns a function that closes the stream', () => {
    vi.stubGlobal('EventSource', FakeEventSource);

    const close = subscribeToPrintJobs(() => {});
    close();

    expect(FakeEventSource.last.close).toHaveBeenCalled();
  });
});

import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  advancePrintJob,
  confirmMachineRepair,
  fetchCapacity,
  fetchMachineState,
  fetchPrintQueue,
  getPrintzApiBase,
  printAgain,
  reportPrintFailed,
  setCapacity,
  simulateMachineBreakdown,
  subscribeToPrintJobs
} from '../../src/lib/api/printzApi.js';
import { RefusedError } from '../../src/lib/errors.js';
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

describe('the print job actions', () => {
  const ID = 'aaaaaaaa-1111-4111-8111-111111111111';
  const BASE = 'http://localhost:3000/api/printz';

  it('advancePrintJob sends POST /print-jobs/{id}/advance and returns the job', async () => {
    const printing = printJob({ status: 'PRINTING' });
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(printing)));
    vi.stubGlobal('fetch', fetchMock);

    await expect(advancePrintJob(ID, BASE)).resolves.toEqual(printing);
    expect(fetchMock).toHaveBeenCalledWith(`${BASE}/print-jobs/${ID}/advance`, { method: 'POST' });
  });

  it('US-PZ-10 AC1: reportPrintFailed sends the reason to POST /print-jobs/{id}/scenarios/print-failed', async () => {
    const result = { affected_order_ids: ['8e7d6c5b-4a39-4281-9f0e-1d2c3b4a5f6e'] };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(result), { status: 202 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(reportPrintFailed(ID, 'The print is blurry', BASE)).resolves.toEqual(result);
    expect(fetchMock).toHaveBeenCalledWith(`${BASE}/print-jobs/${ID}/scenarios/print-failed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'The print is blurry' })
    });
  });

  it('US-PZ-10 AC3: printAgain sends POST /print-jobs/{id}/print-again and returns the job', async () => {
    const queued = printJob({ status: 'QUEUED' });
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(queued)));
    vi.stubGlobal('fetch', fetchMock);

    await expect(printAgain(ID, BASE)).resolves.toEqual(queued);
    expect(fetchMock).toHaveBeenCalledWith(`${BASE}/print-jobs/${ID}/print-again`, { method: 'POST' });
  });

  it.each([
    [404, 'NOT_FOUND', `Print job ${ID} does not exist`],
    [409, 'CONFLICT', `Print job ${ID} is QUEUED, so it did not fail and cannot be printed again`]
  ])("throws a RefusedError with the API's message when PRINTZ refuses with %i", async (status, code, message) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code, message } }), { status })));

    await expect(printAgain(ID)).rejects.toEqual(new RefusedError(message));
  });

  it("throws a plain error, not the gateway's technical message, when PRINTZ is down", async () => {
    const unavailable = { error: { code: 'UNAVAILABLE', message: 'printz-service is unavailable' } };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(unavailable), { status: 502 })));

    const error = await advancePrintJob(ID).catch((caught: unknown) => caught);

    expect(error).not.toBeInstanceOf(RefusedError);
    expect(error).toEqual(new Error('Could not advance the print job (502)'));
  });
});

describe('simulateMachineBreakdown', () => {
  const BASE = 'http://localhost:3000/api/printz';

  it('US-PZ-09 AC1: sends the reason and the repair time to POST /scenarios/machine-breakdown', async () => {
    const result = { affected_order_ids: ['8e7d6c5b-4a39-4281-9f0e-1d2c3b4a5f6e'] };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(result), { status: 202 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(simulateMachineBreakdown('The print head broke down', 24, BASE)).resolves.toEqual(result);
    expect(fetchMock).toHaveBeenCalledWith(`${BASE}/scenarios/machine-breakdown`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'The print head broke down', delay_hours: 24 })
    });
  });

  it('throws a plain error when PRINTZ is down', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 502 })));

    await expect(simulateMachineBreakdown('The printer is jammed', 2)).rejects.toEqual(
      new Error('Could not save the machine breakdown (502)')
    );
  });
});

describe('fetchMachineState', () => {
  const BASE = 'http://localhost:3000/api/printz';

  it('US-PZ-09 AC3: reads GET /machine', async () => {
    const machine = {
      status: 'BROKEN_DOWN',
      reason: 'The print head broke down',
      broke_down_at: '2026-12-15T09:00:00.000Z',
      expected_repair_at: '2026-12-16T09:00:00.000Z'
    };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(machine)));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchMachineState(BASE)).resolves.toEqual(machine);
    expect(fetchMock).toHaveBeenCalledWith(`${BASE}/machine`);
  });

  it('throws when PRINTZ is down', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 502 })));

    await expect(fetchMachineState()).rejects.toEqual(new Error('Could not load the state of the printer (502)'));
  });
});

describe('confirmMachineRepair', () => {
  const BASE = 'http://localhost:3000/api/printz';

  it('US-PZ-09 AC3: sends POST /machine/repair and returns the working printer', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'WORKING' })));
    vi.stubGlobal('fetch', fetchMock);

    await expect(confirmMachineRepair(BASE)).resolves.toEqual({ status: 'WORKING' });
    expect(fetchMock).toHaveBeenCalledWith(`${BASE}/machine/repair`, { method: 'POST' });
  });

  it("throws a RefusedError with the API's message when the printer is not broken down", async () => {
    const message = 'The printer is not broken down, so there is no repair to confirm';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: 'CONFLICT', message } }), { status: 409 })));

    await expect(confirmMachineRepair()).rejects.toEqual(new RefusedError(message));
  });

  it('throws a plain error when PRINTZ is down', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 502 })));

    await expect(confirmMachineRepair()).rejects.toEqual(new Error('Could not confirm the repair (502)'));
  });
});

describe('fetchCapacity', () => {
  const capacity = { capacity_date: '2026-12-10', max_jobs_per_day: 50, planned_jobs: 3, updated_at: '2026-12-10T08:00:00.000Z' };

  it('US-PZ-06 AC1: reads GET /capacity and returns its data', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [capacity] })));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchCapacity('http://localhost:3000/api/printz')).resolves.toEqual([capacity]);
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/printz/capacity');
  });

  it('throws when the API answers with an error status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 503 })));

    await expect(fetchCapacity()).rejects.toThrow('Could not load the daily capacity (503)');
  });
});

describe('setCapacity', () => {
  it('US-PZ-06 AC1: sends PUT /capacity/{capacity_date} with the capacity and returns the day', async () => {
    const saved = { capacity_date: '2026-12-24', max_jobs_per_day: 10, planned_jobs: 0, updated_at: '2026-12-10T08:00:00.000Z' };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(saved)));
    vi.stubGlobal('fetch', fetchMock);

    await expect(setCapacity('2026-12-24', 10, 'http://localhost:3000/api/printz')).resolves.toEqual(saved);
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/printz/capacity/2026-12-24', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ max_jobs_per_day: 10 })
    });
  });

  it('throws when the API refuses the capacity', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 400 })));

    await expect(setCapacity('2026-12-24', -1)).rejects.toThrow('Could not save the daily capacity (400)');
  });
});

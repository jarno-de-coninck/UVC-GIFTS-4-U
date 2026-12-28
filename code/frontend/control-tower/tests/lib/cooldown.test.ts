/**
 * Unit tests for the 5 seconds an action button stays disabled. The timers are fake, so no test waits 5 seconds.
 *
 * @module tests/lib/cooldown
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Cooldown, COOLDOWN_MS } from '../../src/lib/cooldown.svelte.js';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

/** Tests for US-CT-30 AC5: a button is disabled for 5 seconds after its request was sent. */
describe('Cooldown', () => {
  it('is not active before a request was sent', () => {
    expect(new Cooldown().active).toBe(false);
  });

  it('US-CT-30 AC5: is active for 5 seconds after start', () => {
    const cooldown = new Cooldown();

    cooldown.start();

    expect(cooldown.active).toBe(true);
    vi.advanceTimersByTime(COOLDOWN_MS - 1);
    expect(cooldown.active).toBe(true);
    vi.advanceTimersByTime(1);
    expect(cooldown.active).toBe(false);
  });

  it('starts the 5 seconds again when it is started while still active', () => {
    const cooldown = new Cooldown();
    cooldown.start();
    vi.advanceTimersByTime(3000);

    cooldown.start();
    vi.advanceTimersByTime(3000);

    // 6 seconds after the first start, but only 3 after the second
    expect(cooldown.active).toBe(true);
    vi.advanceTimersByTime(2000);
    expect(cooldown.active).toBe(false);
  });

  it('is 5 seconds', () => {
    expect(COOLDOWN_MS).toBe(5000);
  });
});

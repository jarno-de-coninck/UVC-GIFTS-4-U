/**
 * Tests for {@link newTrackingNumber} (US-DHL-02 AC1).
 *
 * @module tests/shipments/trackingNumber
 */
import { describe, it, expect } from '@jest/globals';
import { newTrackingNumber, TRACKING_NUMBER_PATTERN } from '../../src/shipments/trackingNumber.js';

describe('newTrackingNumber', () => {
  it('starts with DHL- and has 10 letters and digits after it', () => {
    expect(newTrackingNumber()).toMatch(TRACKING_NUMBER_PATTERN);
  });

  it('leaves out characters that are easy to mix up (0, O, 1, I)', () => {
    const codes = Array.from({ length: 200 }, () => newTrackingNumber().slice('DHL-'.length)).join('');

    expect(codes).not.toMatch(/[01OI]/);
  });

  it('gives a different number every time', () => {
    const numbers = Array.from({ length: 1000 }, () => newTrackingNumber());

    expect(new Set(numbers).size).toBe(numbers.length);
  });
});

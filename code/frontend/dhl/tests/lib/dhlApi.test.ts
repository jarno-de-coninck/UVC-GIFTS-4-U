/**
 * Tests for the calls to the DHL API.
 *
 * @module tests/lib/dhlApi
 */
import { describe, it, expect } from 'vitest';
import { getDhlApiBase } from '../../src/lib/api/dhlApi.js';

/** Tests for the base URL of the DHL API. */
describe('getDhlApiBase', () => {
  it('uses the gateway path of dhl-service by default', () => {
    expect(getDhlApiBase()).toBe('/api/dhl');
  });

  it('removes slashes at the end of a configured URL', () => {
    expect(getDhlApiBase('http://localhost:3000/api/dhl//')).toBe('http://localhost:3000/api/dhl');
  });
});

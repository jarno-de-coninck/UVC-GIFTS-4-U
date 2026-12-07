import { describe, it, expect } from 'vitest';
import { getHkApiBase } from '../../src/lib/api/hkApi.js';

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

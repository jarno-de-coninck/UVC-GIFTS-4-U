import { describe, it, expect } from 'vitest';
import { getPrintzApiBase } from '../../src/lib/api/printzApi.js';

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

/**
 * Unit tests for the names of the partners.
 *
 * @module tests/lib/partners
 */
import { describe, it, expect } from 'vitest';
import { cleanAssignee } from '../../src/lib/partners.js';

/** Tests for the name an issue is assigned to (US-CT-31 AC1). */
describe('cleanAssignee', () => {
  it.each([
    ['printz', 'PRINTZ'],
    [' PrintZ ', 'PRINTZ'],
    ['dhl', 'DHL'],
    ['WAREHOUSE', 'Warehouse'],
    ['hong kong  novelty goods', 'Hong Kong Novelty Goods']
  ])('saves the partner "%s" with its official name', (typed, saved) => {
    expect(cleanAssignee(typed)).toBe(saved);
  });

  it.each([
    [' Fiona  Koevoets ', 'Fiona Koevoets'],
    ['Sam (PRINTZ)', 'Sam (PRINTZ)'],
    ['prinz', 'prinz'],
    ['  ', '']
  ])('keeps the other name "%s", without extra spaces', (typed, saved) => {
    expect(cleanAssignee(typed)).toBe(saved);
  });
});

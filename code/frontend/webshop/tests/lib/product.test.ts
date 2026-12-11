import { describe, it, expect } from 'vitest';
import { formatPrice } from '../../src/lib/types/product.js';

describe('formatPrice', () => {
  it('shows a price in euros with two decimals', () => {
    expect(formatPrice(24.95)).toBe('€24.95');
    expect(formatPrice(50)).toBe('€50.00');
  });
});

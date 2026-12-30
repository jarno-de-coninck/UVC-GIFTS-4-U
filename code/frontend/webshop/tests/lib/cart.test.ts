import { describe, it, expect, beforeEach } from 'vitest';
import { Cart, CART_STORAGE_KEY } from '../../src/lib/cart.svelte.js';

const birthday = { type: 'TEXT', text: 'Happy birthday' } as const;

describe('cart', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('starts empty', () => {
    const cart = new Cart();

    expect(cart.items).toEqual([]);
    expect(cart.count).toBe(0);
  });

  it('adds an item with its quantity and text personalisation (US-WS-05 AC1)', () => {
    const cart = new Cart();

    cart.add({ sku: 'MUG-WHT-330ML-001', quantity: 2, personalisation: birthday });

    expect(cart.items).toEqual([{ sku: 'MUG-WHT-330ML-001', quantity: 2, personalisation: birthday }]);
    expect(cart.count).toBe(2);
  });

  it('adds to the quantity of a line with the same SKU and personalisation', () => {
    const cart = new Cart();

    cart.add({ sku: 'MUG-WHT-330ML-001', quantity: 1, personalisation: birthday });
    cart.add({ sku: 'MUG-WHT-330ML-001', quantity: 2, personalisation: { ...birthday } });

    expect(cart.items).toEqual([{ sku: 'MUG-WHT-330ML-001', quantity: 3, personalisation: birthday }]);
  });

  it('keeps another personalisation, or none, on its own line', () => {
    const cart = new Cart();

    cart.add({ sku: 'MUG-WHT-330ML-001', quantity: 1, personalisation: birthday });
    cart.add({ sku: 'MUG-WHT-330ML-001', quantity: 1, personalisation: { type: 'TEXT', text: 'For Emma' } });
    cart.add({ sku: 'MUG-WHT-330ML-001', quantity: 1 });

    expect(cart.items).toHaveLength(3);
    expect(cart.count).toBe(3);
  });

  it('refuses a quantity below 1 or a broken number', () => {
    const cart = new Cart();

    expect(() => cart.add({ sku: 'MUG-WHT-330ML-001', quantity: 0 })).toThrow('at least 1');
    expect(() => cart.add({ sku: 'MUG-WHT-330ML-001', quantity: 1.5 })).toThrow('at least 1');
    expect(cart.items).toEqual([]);
  });

  it('keeps the items after a reload', () => {
    new Cart().add({ sku: 'MUG-WHT-330ML-001', quantity: 2, personalisation: birthday });

    const afterReload = new Cart();

    expect(afterReload.items).toEqual([{ sku: 'MUG-WHT-330ML-001', quantity: 2, personalisation: birthday }]);
  });

  it('starts empty when the saved cart is broken, and skips broken items', () => {
    localStorage.setItem(CART_STORAGE_KEY, '{not json');
    expect(new Cart().items).toEqual([]);

    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([{ sku: 'TSH-WHT-M-001', quantity: 1 }, { sku: 5 }, { sku: 'X', quantity: 0 }]));
    expect(new Cart().items).toEqual([{ sku: 'TSH-WHT-M-001', quantity: 1 }]);
  });

  it('can be emptied', () => {
    const cart = new Cart();
    cart.add({ sku: 'MUG-WHT-330ML-001', quantity: 1 });

    cart.clear();

    expect(cart.items).toEqual([]);
    expect(new Cart().items).toEqual([]);
  });
});

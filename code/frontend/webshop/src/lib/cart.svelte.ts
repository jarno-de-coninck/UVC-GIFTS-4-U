/**
 * The cart: the products the customer wants to order, with their quantity and personalisation.
 *
 * The items are kept in localStorage, so the cart survives a reload. The cart page follows in US-WS-07;
 * an order is placed with these items through `POST /orders`.
 *
 * @module lib/cart
 */
import type { Personalisation } from './types/personalisation.js';

/** One line in the cart, in the shape of an item of `POST /orders`. */
export interface CartItem {
  sku: string;
  quantity: number;
  personalisation?: Personalisation;
}

export const CART_STORAGE_KEY = 'gifts4u.cart';

/** Two items are the same line when they have the same SKU and the same personalisation. */
function sameLine(a: CartItem, b: CartItem): boolean {
  return a.sku === b.sku && JSON.stringify(a.personalisation ?? null) === JSON.stringify(b.personalisation ?? null);
}

function isCartItem(value: unknown): value is CartItem {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  return typeof item.sku === 'string' && Number.isInteger(item.quantity) && (item.quantity as number) >= 1;
}

/** The saved items, or an empty cart when nothing (valid) is saved. */
function load(storage: Storage | undefined): CartItem[] {
  try {
    const saved: unknown = JSON.parse(storage?.getItem(CART_STORAGE_KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter(isCartItem) : [];
  } catch {
    return [];
  }
}

export class Cart {
  items = $state<CartItem[]>([]);

  /** Number of products in the cart, counting the quantity of every line. */
  count = $derived(this.items.reduce((total, item) => total + item.quantity, 0));

  private readonly storage: Storage | undefined;

  /** @param storage Where the items are saved; leave it out for the browser's localStorage. */
  constructor(storage: Storage | undefined = globalThis.localStorage) {
    this.storage = storage;
    this.items = load(storage);
  }

  /**
   * Adds a product. The same SKU with the same personalisation adds to the quantity of that line;
   * another personalisation becomes its own line.
   */
  add(item: CartItem): void {
    if (!Number.isInteger(item.quantity) || item.quantity < 1) {
      throw new Error('The quantity must be a whole number of at least 1');
    }
    const existing = this.items.find((line) => sameLine(line, item));
    if (existing) {
      existing.quantity += item.quantity;
    } else {
      this.items.push({ ...item });
    }
    this.save();
  }

  clear(): void {
    this.items = [];
    this.save();
  }

  private save(): void {
    this.storage?.setItem(CART_STORAGE_KEY, JSON.stringify(this.items));
  }
}

/** The cart of this browser. */
export const cart = new Cart();

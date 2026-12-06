/**
 * Shared types for the webshop-service.
 *
 * @module types
 */

/** What a customer sends when placing an order. */
export interface OrderInput {
  product: string;
  quantity: number;
}

/** An order as published to the message broker. */
export interface Order extends OrderInput {
  id: string;
  createdAt: string;
}

/**
 * A catalogue entry as the webshop stores it (`PRODUCT` in the webshop ERD).
 *
 * `cachedStockLevel` is a copy of the warehouse stock, kept here so the webshop
 * does not have to ask the warehouse on every request (TR002 / TR003).
 */
export interface ProductRecord {
  sku: string;
  name: string;
  description: string;
  unitPrice: number;
  cachedStockLevel: number;
  stockUpdatedAt: string;
}

/** A product as returned by `GET /products` (products/api-specification.md). */
export interface Product {
  sku: string;
  name: string;
  description: string;
  unit_price: number;
  /** `cached_stock_level` of the catalogue entry. */
  stock_level: number;
  in_stock: boolean;
  /** 6 when in stock, longer when out of stock. */
  expected_delivery_days: number;
}

/** Where the catalogue is read from. The service depends on this, not on a concrete store. */
export interface ProductRepository {
  /** All catalogue entries, in a stable order. */
  findAll(): ProductRecord[];
  /** One catalogue entry, or `undefined` when the SKU does not exist. */
  findBySku(sku: string): ProductRecord | undefined;
}

/**
 * Anything that can publish messages to an exchange.
 *
 * Services depend on this interface instead of on RabbitMQ directly, so the
 * broker can be swapped out (or faked in tests) without changing the service.
 */
export interface MessagePublisher {
  /**
   * Publishes a message to an exchange.
   *
   * @param exchange - Name of the exchange to publish to.
   * @param message - Any JSON-serialisable value.
   */
  publish(exchange: string, message: unknown): void;
}

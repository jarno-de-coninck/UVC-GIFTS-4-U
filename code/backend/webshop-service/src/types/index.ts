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
 * A product as returned by `GET /products` and `GET /products/:sku`
 * (Product resource in products/api-specification.md).
 */
export interface Product {
  sku: string;
  name: string;
  description: string;
  unit_price: number;
  stock_level: number;
  in_stock: boolean;
  expected_delivery_days: number; // check the spec: it may be nullable
}

/** One page of products, in the same shape as every list in the API specification. */
export interface ProductList {
  data: Product[];
  page: number;
  page_size: number;
  total: number;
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

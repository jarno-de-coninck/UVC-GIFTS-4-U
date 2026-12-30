/**
 * Shared types for the webshop-service.
 *
 * @module types
 */

/** `Personalisation` from products/api-message-design.md: `text` for TEXT, `asset_url` for PHOTO and LOGO. */
export interface Personalisation {
  type: 'PHOTO' | 'TEXT' | 'LOGO';
  text?: string;
  asset_url?: string;
}

/** `OrderLine` from products/api-message-design.md. No personalisation means a blank product. */
export interface OrderLine {
  order_item_id: string;
  sku: string;
  quantity: number;
  personalisation?: Personalisation;
}

/** `Address` from products/api-message-design.md. */
export interface Address {
  street: string;
  postal_code: string;
  city: string;
  /** 2-letter code, for example `NL` */
  country: string;
}

/** The Order resource of products/api-specification.md, as `POST /orders` returns it (without `history`). */
export interface Order {
  order_id: string;
  order_number: string;
  status: string;
  /** True for B2B */
  is_priority: boolean;
  payment_status: 'PAID' | 'FAILED';
  /** Calculated from the items */
  total: number;
  promised_delivery_date: string;
  /** Filled when an item can't be delivered within 6 days */
  delivery_warning: string | null;
  delivery_address: Address;
  items: OrderLine[];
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
  expected_delivery_days: number;
}

/** One page of products, in the same shape as every list in the API specification. */
export interface ProductList {
  data: Product[];
  page: number;
  page_size: number;
  total: number;
}

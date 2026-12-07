/**
 * Readable label and icon per order status, in happy flow order (products/api-message-design.md, "Order status in the Control Tower").
 * Label and icon together, so a status never relies on colour alone (NFR008).
 */
export const STATUS = {
  ORDER_RECEIVED: { label: 'Order received', icon: 'inbox' },
  STOCK_RESERVED: { label: 'Stock reserved', icon: 'inventory_2' },
  SENT_TO_PRINT: { label: 'Sent to print', icon: 'send' },
  PRINTING: { label: 'Printing', icon: 'print' },
  READY_TO_SHIP: { label: 'Ready to ship', icon: 'outbox' },
  IN_TRANSIT: { label: 'In transit', icon: 'local_shipping' },
  DELIVERED: { label: 'Delivered', icon: 'check_circle' }
} as const;

/** The status of an order, as `current_status` in the API. */
export type OrderStatus = keyof typeof STATUS;

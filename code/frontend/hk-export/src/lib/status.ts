/**
 * Readable label per restock order status (products/api-specification.md, SupplierRestockOrder).
 * The label is text, so a status never relies on colour alone.
 */
export const STATUS = {
  CONFIRMED: { label: 'Confirmed' },
  PARTIALLY_DISPATCHED: { label: 'Partially dispatched' },
  DISPATCHED: { label: 'Dispatched' }
} as const;

/** The status of a restock order, as `status` in the API. */
export type RestockOrderStatus = keyof typeof STATUS;

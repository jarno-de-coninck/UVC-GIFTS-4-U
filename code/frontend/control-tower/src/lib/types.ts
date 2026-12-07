/** The TrackedOrder resource of the Control Tower API (products/api-specification.md). */
export type TrackedOrder = {
  order_id: string;
  order_number: string;
  customer_type: 'B2B' | 'B2C';
};

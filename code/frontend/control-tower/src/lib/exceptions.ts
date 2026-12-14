/**
 * Readable label per exception type (ExceptionType in products/api-message-design.md),
 * with the names the acceptance criteria of US-CT-08 use.
 */
export const EXCEPTION_LABELS = {
  OUT_OF_STOCK: 'Out of stock',
  MACHINE_BREAKDOWN: 'Print machine breakdown',
  PRINT_FAILED: 'Print failed',
  CUSTOMS_DELAY: 'Stuck in customs',
  VEHICLE_SHORTAGE: 'Carrier capacity shortage (vehicles)',
  STAFF_UNAVAILABLE: 'Carrier capacity shortage (staff)',
  LOST_PACKAGE: 'Lost package',
  FAILED_DELIVERY: 'Failed delivery',
  WRONG_ADDRESS: 'Wrong address',
  DISPATCH_DELAY: 'Dispatch delay'
} as const;

/** The type of an exception, as `exception_type` in the API. */
export type ExceptionType = keyof typeof EXCEPTION_LABELS;

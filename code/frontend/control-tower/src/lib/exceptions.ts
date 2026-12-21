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

/** Readable label per follow-up status of an issue (US-CT-31), in the order the employee goes through them. */
export const FOLLOW_UP_LABELS = { OPEN: 'Open', IN_PROGRESS: 'In progress', RESOLVED: 'Resolved' } as const;

/** How far the follow-up of an issue is, as `follow_up_status` in the API. */
export type FollowUpStatus = keyof typeof FOLLOW_UP_LABELS;

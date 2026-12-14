/**
 * Readable label and icon per return step (US-CT-12), in the order a return goes through them.
 * Label and icon together, so a step never relies on colour alone.
 */
export const RETURN_STEPS = {
  REQUESTED: { label: 'Return requested', icon: 'assignment_return' },
  ASSESSED: { label: 'Return assessed', icon: 'fact_check' },
  RECEIVED: { label: 'Return received', icon: 'move_to_inbox' }
} as const;

/** The step of a return, as `latest_return.step` in the API. */
export type ReturnStep = keyof typeof RETURN_STEPS;

/** Readable return reason per ReturnReason of products/api-message-design.md (US-CT-12 AC2). */
export const RETURN_REASONS = {
  WRONG_PRODUCT: 'Wrong product',
  WRONG_PRINT: 'Wrong photo/print',
  DAMAGED: 'Damaged',
  OTHER: 'Other'
} as const;

/** The reason of a return, as `latest_return.reason` in the API. */
export type ReturnReason = keyof typeof RETURN_REASONS;

/** Readable agreed outcome per ReturnResolution of products/api-message-design.md (US-CT-12 AC3). */
export const RETURN_OUTCOMES = {
  REPRINT: 'Reprint agreed',
  REPLACEMENT: 'Replacement agreed',
  REFUND: 'Refund agreed',
  REJECTED: 'Return rejected'
} as const;

/** The agreed outcome of a return, as `latest_return.outcome` in the API. */
export type ReturnOutcome = keyof typeof RETURN_OUTCOMES;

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

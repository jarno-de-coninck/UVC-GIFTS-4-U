/**
 * The reasons a tester can pick for a simulated print problem, per problem category (US-PZ-11 AC1).
 * A reason is always picked from this list, so every problem belongs to a quantity, quality or time
 * category. PRINTZ only causes quality problems (a failed print) and time problems (a machine breakdown).
 */
export const REASONS = {
  QUALITY: [
    'The print is blurry',
    'The colours are wrong',
    'The print is not aligned',
    'The product was damaged while printing'
  ],
  TIME: ['The print head broke down', 'The printer is jammed', 'A power outage stopped the printer', 'Maintenance takes longer than planned']
} as const;

/** The problem category of a reason, as `problem_dimension` in the API. */
export type ProblemDimension = keyof typeof REASONS;

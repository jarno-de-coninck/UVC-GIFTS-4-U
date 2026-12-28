/** Gateway prefix of printz-service (products/api-specification.md). */
export const DEFAULT_PRINTZ_API_BASE = '/api/printz';

/**
 * Returns the configured PRINTZ API base URL (via the API gateway by default).
 *
 * Every call of this frontend goes to this base URL, so it only talks to the PRINTZ API (US-PZ-07 AC3).
 */
export function getPrintzApiBase(configuredBase?: string): string {
  const raw = configuredBase ?? import.meta.env.VITE_PRINTZ_API_URL ?? DEFAULT_PRINTZ_API_BASE;
  return raw.replace(/\/+$/, '');
}

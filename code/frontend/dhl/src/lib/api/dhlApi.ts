/** Gateway prefix of dhl-service (products/api-specification.md). */
export const DEFAULT_DHL_API_BASE = '/api/dhl';

/**
 * Returns the configured DHL API base URL (via the API gateway by default).
 */
export function getDhlApiBase(configuredBase?: string): string {
  const raw = configuredBase ?? import.meta.env.VITE_DHL_API_URL ?? DEFAULT_DHL_API_BASE;
  return raw.replace(/\/+$/, '');
}

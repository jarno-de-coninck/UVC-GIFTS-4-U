/** Gateway prefix of hk-export-service (products/api-specification.md). */
export const DEFAULT_HK_API_BASE = '/api/hk-export';

/**
 * Returns the configured HK Export API base URL (via the API gateway by default).
 */
export function getHkApiBase(configuredBase?: string): string {
  const raw = configuredBase ?? import.meta.env.VITE_HK_API_URL ?? DEFAULT_HK_API_BASE;
  return raw.replace(/\/+$/, '');
}

/**
 * Addresses as they arrive in a transport request (API Message Design, Address).
 *
 * @module shipments/address
 */

/** The shared Address object of the API Message Design. */
export type Address = {
  /** Street and house number. */
  street: string;
  postal_code: string;
  city: string;
  /** 2-letter code, for example `NL`. */
  country: string;
};

/**
 * One readable line for the `origin_address` / `destination_address` column,
 * for example `Printstraat 1, 4331 AB Middelburg`.
 *
 * The country is stored in its own column (`origin_country` /
 * `destination_country`), because the customs rule (DHL-FR008) needs it on
 * its own, so it is left out here.
 */
export function formatAddress({ street, postal_code: postalCode, city }: Address): string {
  return `${street}, ${postalCode} ${city}`;
}

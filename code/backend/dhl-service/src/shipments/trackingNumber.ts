/**
 * Tracking numbers for shipments (US-DHL-02 AC1).
 *
 * @module shipments/trackingNumber
 */
import { randomInt } from 'node:crypto';

/** Letters and digits without the ones that are easy to mix up when read aloud (0/O, 1/I). */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Characters after the `DHL-` prefix: 32^10 possible numbers, so a repeat is extremely unlikely. */
export const TRACKING_NUMBER_LENGTH = 10;

/** `DHL-` followed by {@link TRACKING_NUMBER_LENGTH} characters from {@link ALPHABET}. */
export const TRACKING_NUMBER_PATTERN = new RegExp(`^DHL-[${ALPHABET}]{${TRACKING_NUMBER_LENGTH}}$`);

/**
 * A new random tracking number, for example `DHL-K7QW2M9XRT`.
 *
 * Uses a cryptographic random source, so numbers can not be guessed from
 * earlier ones. Uniqueness is guaranteed by the unique index on
 * `tracking_number`: the caller tries again with a new number in the
 * (very rare) case that one is already taken.
 */
export function newTrackingNumber(): string {
  let code = '';
  for (let i = 0; i < TRACKING_NUMBER_LENGTH; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return `DHL-${code}`;
}

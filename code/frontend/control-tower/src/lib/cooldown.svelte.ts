/**
 * The 5 seconds an action button stays disabled after its request was sent (US-CT-30 AC5).
 *
 * @module cooldown
 */

/** How long an action button stays disabled after its request was sent (US-CT-30 AC5). */
export const COOLDOWN_MS = 5000;

/**
 * Disables an action button for 5 seconds after its request was sent,
 * so the employee can't send the same request twice by accident (US-CT-30 AC5).
 * A class in a .svelte.ts file, because `active` is reactive state the button reads.
 */
export class Cooldown {
  /** True for 5 seconds after start() */
  active = $state(false);
  #timer: ReturnType<typeof setTimeout> | undefined;

  /** Starts the 5 seconds again, also when they were still running. */
  start() {
    clearTimeout(this.#timer);
    this.active = true;
    this.#timer = setTimeout(() => (this.active = false), COOLDOWN_MS);
  }
}

/**
 * Errors of the HK Export API that the page shows to the user.
 *
 * @module errors
 */

/**
 * The API refused a request because of the state of the restock order (409) or a business rule (422).
 * Trying again won't help, and the API's message is written for people, so the page shows it as it is.
 */
export class RefusedError extends Error {}

/**
 * Errors of the HK Export API that the page shows to the user.
 *
 * @module errors
 */

/**
 * The API refused a request because the restock order does not exist (404), because of its state (409)
 * or because of a business rule (422).
 * Trying again won't help, and the API's message is written for people, so the page shows it as it is.
 */
export class RefusedError extends Error {}

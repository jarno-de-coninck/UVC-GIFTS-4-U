/**
 * Errors of the PRINTZ API that the page shows to the user.
 *
 * @module errors
 */

/**
 * The API refused a request because the print job does not exist (404) or because of its status (409).
 * Trying again won't help, and the API's message is written for people, so the page shows it as it is.
 */
export class RefusedError extends Error {}

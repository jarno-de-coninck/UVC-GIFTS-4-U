/** The API refused an action because of the state of the order (409); trying again won't help, so the message says why. */
export class ConflictError extends Error {}

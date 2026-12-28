/**
 * Matches the `Personalisation` object in `products/api-message-design.md`: a text,
 * or the `asset_url` of an uploaded photo or logo.
 */
export type Personalisation = { type: 'TEXT'; text: string } | { type: 'PHOTO' | 'LOGO'; asset_url: string };

/** What the customer chose on the product page. `NONE` is a blank product; photo and logo follow with the upload (US-WS-05 AC2). */
export type PersonalisationChoice = 'NONE' | 'TEXT';

/** The longest text a customer can have printed (US-WS-05 AC1): fits a name or a short wish. */
export const MAX_TEXT_LENGTH = 50;

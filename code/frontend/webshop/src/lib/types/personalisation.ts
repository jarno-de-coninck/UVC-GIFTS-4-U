/**
 * Matches the `Personalisation` object in `products/api-message-design.md`: a text,
 * or the `asset_url` of an uploaded photo or logo.
 */
export type Personalisation = { type: 'TEXT'; text: string } | { type: 'PHOTO' | 'LOGO'; asset_url: string };

/** What the customer chose on the product page. `NONE` is a blank product. */
export type PersonalisationChoice = 'NONE' | Personalisation['type'];

/** The longest text a customer can have printed (US-WS-05 AC1): fits a name or a short wish. */
export const MAX_TEXT_LENGTH = 50;

/** The largest photo or logo a customer can upload (US-WS-05 AC3), the same as in webshop-service. */
export const MAX_UPLOAD_MB = 5;

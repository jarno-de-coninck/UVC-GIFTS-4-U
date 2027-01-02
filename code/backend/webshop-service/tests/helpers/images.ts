/** A complete PNG of 1 by 1 pixel. */
export const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

/** The start of a JPG, enough to recognise the type. */
export const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('JFIF')]);

/** A PNG of exactly `size` bytes. */
export const pngOfSize = (size: number): Buffer => Buffer.concat([png, Buffer.alloc(size - png.length)]);

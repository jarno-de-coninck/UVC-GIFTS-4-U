/**
 * Saves the photos and logos customers upload for their personalisation (US-WS-05 AC2-3).
 *
 * @module services/UploadService
 */
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ValidationError } from '../lib/errors.js';

/** The largest file a customer can upload: 5 MB. */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** Where a browser finds the uploads: the path on the API gateway, which forwards it to `/uploads`. */
export const ASSET_URL_PREFIX = '/api/webshop/uploads';

/** The first bytes of every file of a type. The name and the type the browser sends can be anything. */
const SIGNATURES = [
  { extension: 'png', bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  { extension: 'jpg', bytes: Buffer.from([0xff, 0xd8, 0xff]) },
];

export class UploadService {
  /** @param directory - Where the files are saved. It is created with the first upload. */
  constructor(private readonly directory: string) {}

  /**
   * Saves an image under a new, random name, so an upload never replaces another one and its URL can not be guessed.
   *
   * @param content - The uploaded file.
   * @returns The `asset_url` for the personalisation of an order item.
   * @throws {ValidationError} When the content is not a PNG or JPG.
   */
  async saveImage(content: Buffer): Promise<string> {
    const type = SIGNATURES.find(({ bytes }) => content.subarray(0, bytes.length).equals(bytes));
    if (!type) throw new ValidationError('This file is not an image we can print. Upload a PNG or JPG.');

    const name = `${randomUUID()}.${type.extension}`;
    await mkdir(this.directory, { recursive: true });
    await writeFile(join(this.directory, name), content, { flag: 'wx' });
    return `${ASSET_URL_PREFIX}/${name}`;
  }
}

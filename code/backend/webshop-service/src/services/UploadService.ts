/**
 * Saves the photos and logos customers upload for their personalisation (US-WS-05 AC2).
 *
 * @module services/UploadService
 */
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Where a browser finds the uploads: the path on the API gateway, which forwards it to `/uploads`. */
export const ASSET_URL_PREFIX = '/api/webshop/uploads';

export class UploadService {
  /** @param directory - Where the files are saved. It is created with the first upload. */
  constructor(private readonly directory: string) {}

  /**
   * Saves an image under a new, random name, so an upload never replaces another one and its URL can not be guessed.
   *
   * @param content - The uploaded file.
   * @param mimeType - Its type, for example `image/png`.
   * @returns The `asset_url` for the personalisation of an order item.
   */
  async saveImage(content: Buffer, mimeType: string): Promise<string> {
    const name = `${randomUUID()}.${mimeType === 'image/png' ? 'png' : 'jpg'}`;
    await mkdir(this.directory, { recursive: true });
    await writeFile(join(this.directory, name), content, { flag: 'wx' });
    return `${ASSET_URL_PREFIX}/${name}`;
  }
}

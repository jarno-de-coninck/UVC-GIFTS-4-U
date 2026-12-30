/**
 * Tests for `/uploads` with the real service and a temporary directory (US-WS-05 AC2).
 *
 * @module tests/routes/uploads
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect, beforeAll, afterEach, afterAll } from '@jest/globals';
import type { Express } from 'express';
import request from 'supertest';
import { jpg, png } from '../helpers/images.js';

const directory = mkdtempSync(join(tmpdir(), 'webshop-uploads-'));
let app: Express;

const upload = (content: Buffer, filename = 'photo.png') => request(app).post('/uploads').attach('file', content, filename);
const savedFiles = () => readdirSync(directory);

beforeAll(async () => {
  // Read when the services are created, so set it before importing the app
  process.env.UPLOADS_DIR = directory;
  ({ app } = await import('../../src/app.js'));
});

afterEach(() => {
  for (const file of savedFiles()) rmSync(join(directory, file));
});

afterAll(() => {
  rmSync(directory, { recursive: true, force: true });
});

describe('POST /uploads (US-WS-05 AC2)', () => {
  it.each([
    ['PNG', png, 'png'],
    ['JPG', jpg, 'jpg'],
  ])('saves a %s and returns its asset_url on the gateway', async (_type, content, extension) => {
    const res = await upload(content, `photo.${extension}`);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ asset_url: expect.stringMatching(new RegExp(`^/api/webshop/uploads/[0-9a-f-]{36}\\.${extension}$`)) });
    expect(savedFiles()).toEqual([res.body.asset_url.split('/').pop()]);
    expect(readFileSync(join(directory, savedFiles()[0]))).toEqual(content);
  });

  it('never uses the name of the customer, so an upload can not replace another file', async () => {
    const first = await upload(png, '../../server.js');
    const second = await upload(png, '../../server.js');

    expect(first.body.asset_url).not.toBe(second.body.asset_url);
    expect(savedFiles()).toHaveLength(2);
    expect(savedFiles().join()).not.toContain('server');
  });
});

describe('POST /uploads without a usable file', () => {
  it('refuses a request without a file, or with the file in another field', async () => {
    const without = await request(app).post('/uploads').send({});
    const other = await request(app).post('/uploads').attach('photo', png, 'photo.png');

    for (const res of [without, other]) {
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
    expect(savedFiles()).toEqual([]);
  });
});

describe('GET /uploads/:name', () => {
  it('returns the uploaded image', async () => {
    const name = (await upload(png)).body.asset_url.split('/').pop();

    const res = await request(app).get(`/uploads/${name}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.body).toEqual(png);
  });

  it.each(['/uploads/unknown.png', '/uploads/', '/uploads/..%2f..%2fpackage.json'])('responds 404 NOT_FOUND to %s', async (path) => {
    const res = await request(app).get(path);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});

/**
 * An upload to the webshop goes through the gateway unchanged (US-WS-05 AC2).
 *
 * @module tests/webshopUploads
 */
import { createServer, request as httpRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import type { Express } from 'express';

/** Stands in for webshop-service: remembers the last request. */
let upstream: Server;
let received: { url?: string; contentType?: string; body: Buffer };
let app: Express;

beforeAll(async () => {
  upstream = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      received = { url: req.url, contentType: req.headers['content-type'], body: Buffer.concat(chunks) };
      res.writeHead(201, { 'Content-Type': 'application/json' }).end('{}');
    });
  });
  await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
  // The route module reads its target URL at import time, so set it before importing the app
  process.env.WEBSHOP_SERVICE_URL = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
  ({ app } = await import('../src/app.js'));
});

afterAll(async () => {
  await new Promise((resolve) => upstream.close(resolve));
});

describe('POST /api/webshop', () => {
  it.each([10, 1024 * 1024])('forwards an uploaded file of %i bytes unchanged', async (size) => {
    const file = Buffer.alloc(size, 0xfe);

    const res = await request(app).post('/api/webshop/uploads').attach('file', file, 'photo.png');

    expect(res.status).toBe(201);
    expect(received.url).toBe('/uploads');
    expect(received.contentType).toContain('multipart/form-data; boundary=');
    expect(received.body.includes(file)).toBe(true);
    expect(received.body.toString('latin1')).toContain('name="file"; filename="photo.png"');
  });

  // Browsers often send the headers first; then nothing of the file has arrived when the gateway handles the request
  it('forwards a file that arrives after the headers unchanged', async () => {
    const gateway = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => gateway.once('listening', resolve));
    const body = Buffer.from('--x\r\nContent-Disposition: form-data; name="file"; filename="photo.png"\r\n\r\nimage\r\n--x--\r\n');

    try {
      const status = await new Promise((resolve, reject) => {
        const req = httpRequest(
          {
            port: (gateway.address() as AddressInfo).port,
            host: '127.0.0.1',
            method: 'POST',
            path: '/api/webshop/uploads',
            headers: { 'Content-Type': 'multipart/form-data; boundary=x', 'Content-Length': body.length },
          },
          (res) => {
            res.resume();
            resolve(res.statusCode);
          },
        );
        req.on('error', reject);
        req.flushHeaders();
        setTimeout(() => req.end(body), 100);
      });

      expect(status).toBe(201);
      expect(received.body.toString()).toBe(body.toString());
    } finally {
      await new Promise((resolve) => gateway.close(resolve));
    }
  });

  it('still forwards a JSON body', async () => {
    await request(app).post('/api/webshop/orders').send({ items: [1] });

    expect(JSON.parse(received.body.toString())).toEqual({ items: [1] });
  });
});

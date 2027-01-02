import { createProxyMiddleware, fixRequestBody } from 'http-proxy-middleware';
import type { ServerResponse } from 'http';

const target = process.env.WEBSHOP_SERVICE_URL || 'http://localhost:4002';

export const WEBSHOP_PATHS = ['/api/webshop'];

export const webshopProxy = createProxyMiddleware({
  target,
  changeOrigin: true,
  pathFilter: WEBSHOP_PATHS,
  pathRewrite: { '^/api/webshop': '' },
  on: {
    proxyReq: (proxyReq, req) => {
      // express.json() does not read an upload, so it is still complete: fixRequestBody would replace it with an empty form
      if (req.headers['content-type']?.startsWith('multipart/form-data')) return;
      fixRequestBody(proxyReq, req);
    },
    error: (_err, _req, res) => {
      const response = res as ServerResponse;
      response.writeHead(502, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({
        error: { code: 'UNAVAILABLE', message: 'webshop-service is unavailable' }
      }));
    },
  },
});
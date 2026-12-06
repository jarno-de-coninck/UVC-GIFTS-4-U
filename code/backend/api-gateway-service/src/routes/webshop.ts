import { createProxyMiddleware, fixRequestBody } from 'http-proxy-middleware';
import type { ServerResponse } from 'http';

const target = process.env.WEBSHOP_SERVICE_URL || 'http://localhost:4002';

export const WEBSHOP_PATHS = ['/api/webshop'];

/** Everything under /api/webshop goes to the webshop-service, without that prefix (products/api-specification.md). */
export const webshopProxy = createProxyMiddleware({
  target,
  changeOrigin: true,
  pathFilter: WEBSHOP_PATHS,
  pathRewrite: { '^/api/webshop': '' },
  on: {
    // express.json() already read the body; send it again, or POST requests arrive empty
    proxyReq: fixRequestBody,
    error: (_err, _req, res) => {
      const response = res as ServerResponse;
      response.writeHead(502, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'webshop-service is unavailable' } }));
    },
  },
});

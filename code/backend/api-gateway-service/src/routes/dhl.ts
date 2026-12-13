import { createProxyMiddleware, fixRequestBody } from 'http-proxy-middleware';
import type { ServerResponse } from 'http';

const target = process.env.DHL_SERVICE_URL || 'http://localhost:4005';

export const DHL_PATHS = ['/api/dhl'];

/** Everything under /api/dhl goes to dhl-service, without that prefix (products/api-specification.md). */
export const dhlProxy = createProxyMiddleware({
  target,
  changeOrigin: true,
  pathFilter: DHL_PATHS,
  pathRewrite: { '^/api/dhl': '' },
  on: {
    // express.json() already read the body; re-send it so POST requests arrive intact
    proxyReq: fixRequestBody,
    error: (_err, _req, res) => {
      const response = res as ServerResponse;
      response.writeHead(502, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'dhl-service is unavailable' } }));
    },
  },
});

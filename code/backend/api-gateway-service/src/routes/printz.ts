import { createProxyMiddleware, fixRequestBody } from 'http-proxy-middleware';
import type { ServerResponse } from 'http';

const target = process.env.PRINTZ_SERVICE_URL || 'http://localhost:4004';

export const PRINTZ_PATHS = ['/api/printz'];

/** Everything under /api/printz goes to printz-service, without that prefix (products/api-specification.md). */
export const printzProxy = createProxyMiddleware({
  target,
  changeOrigin: true,
  pathFilter: PRINTZ_PATHS,
  pathRewrite: { '^/api/printz': '' },
  on: {
    // express.json() already read the body; re-send it so POST requests arrive intact
    proxyReq: fixRequestBody,
    error: (_err, _req, res) => {
      const response = res as ServerResponse;
      response.writeHead(502, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'printz-service is unavailable' } }));
    },
  },
});

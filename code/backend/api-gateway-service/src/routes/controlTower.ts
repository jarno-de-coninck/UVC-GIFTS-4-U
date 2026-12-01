import { createProxyMiddleware, fixRequestBody } from 'http-proxy-middleware';
import type { ServerResponse } from 'http';

const target = process.env.CONTROL_TOWER_SERVICE_URL || 'http://localhost:4007';

/** Everything under /api/control-tower goes to the Control Tower, without that prefix (products/api-specification.md). */
export const controlTowerProxy = createProxyMiddleware({
  target,
  changeOrigin: true,
  pathFilter: '/api/control-tower',
  pathRewrite: { '^/api/control-tower': '' },
  on: {
    // express.json() already read the body; send it again, or PATCH requests arrive empty
    proxyReq: fixRequestBody,
    error: (_err, _req, res) => {
      const response = res as ServerResponse;
      response.writeHead(502, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'control-tower-service is unavailable' } }));
    },
  },
});

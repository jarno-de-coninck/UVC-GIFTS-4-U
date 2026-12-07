import { createProxyMiddleware, fixRequestBody } from 'http-proxy-middleware';
import type { ServerResponse } from 'http';

const target = process.env.WAREHOUSE_SERVICE_URL || 'http://localhost:4003';

export const WAREHOUSE_PATHS = ['/api/warehouse'];

/** Everything under /api/warehouse goes to warehouse-service, without that prefix (products/api-specification.md). */
export const warehouseProxy = createProxyMiddleware({
  target,
  changeOrigin: true,
  pathFilter: WAREHOUSE_PATHS,
  pathRewrite: { '^/api/warehouse': '' },
  on: {
    // express.json() already read the body; re-send it so POST/PATCH/PUT requests arrive intact
    proxyReq: fixRequestBody,
    error: (_err, _req, res) => {
      const response = res as ServerResponse;
      response.writeHead(502, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'warehouse-service is unavailable' } }));
    },
  },
});

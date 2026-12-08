import { createProxyMiddleware, fixRequestBody } from 'http-proxy-middleware';
import type { ServerResponse } from 'http';

const target = process.env.HK_EXPORT_SERVICE_URL || 'http://localhost:4006';

export const HK_EXPORT_PATHS = ['/api/hk-export'];

/** Everything under /api/hk-export goes to hk-export-service, without that prefix (products/api-specification.md). */
export const hkExportProxy = createProxyMiddleware({
  target,
  changeOrigin: true,
  pathFilter: HK_EXPORT_PATHS,
  pathRewrite: { '^/api/hk-export': '' },
  on: {
    // express.json() already read the body; re-send it so POST requests arrive intact
    proxyReq: fixRequestBody,
    error: (_err, _req, res) => {
      const response = res as ServerResponse;
      response.writeHead(502, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'hk-export-service is unavailable' } }));
    },
  },
});

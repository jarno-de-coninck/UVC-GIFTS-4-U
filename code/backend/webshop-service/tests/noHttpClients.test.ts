/**
 * The webshop has no HTTP client (US-WS-04 AC3, WS-TR003).
 *
 * Lint blocks importing one; this test fails as soon as one is added to package.json,
 * before anyone imports it. Same check as in warehouse-service and hk-export-service.
 *
 * @module tests/noHttpClients
 */
import { readFileSync } from 'node:fs';
import { describe, it, expect } from '@jest/globals';

// Keep in sync with HTTP_CLIENTS in eslint.config.js (the Node built-ins cannot be installed)
const HTTP_CLIENTS = ['axios', 'node-fetch', 'undici', 'got'];

const packageJson = JSON.parse(readFileSync('package.json', 'utf8')) as {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

describe('package.json', () => {
  it.each(['dependencies', 'devDependencies'] as const)('has no HTTP client in %s', (section) => {
    const installed = Object.keys(packageJson[section] ?? {});

    expect(installed.filter((name) => HTTP_CLIENTS.includes(name))).toEqual([]);
  });
});

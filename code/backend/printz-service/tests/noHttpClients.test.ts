/**
 * Guards PZ-TR004 (US-PZ-16 AC3): PRINTZ makes no HTTP calls to other services.
 *
 * ESLint blocks importing an HTTP client in the code; this test also fails
 * as soon as one is installed, before anyone uses it.
 *
 * @module tests/noHttpClients
 */
import { readFileSync } from 'node:fs';
import { describe, it, expect } from '@jest/globals';

/** Keep in sync with HTTP_CLIENTS in eslint.config.js (http/https are built in, so not in package.json). */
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

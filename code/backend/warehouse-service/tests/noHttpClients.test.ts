import { readFileSync } from 'node:fs';
import { describe, it, expect } from '@jest/globals';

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

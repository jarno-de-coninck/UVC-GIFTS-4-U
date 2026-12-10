/**
 * Guards DHL-TR004 (US-DHL-17 AC2): DHL makes no HTTP calls to other services.
 *
 * ESLint blocks importing an HTTP client in the code; this test also fails
 * as soon as one is installed, before anyone uses it, and when src imports
 * one or calls fetch (for example when lint was skipped).
 *
 * @module tests/noHttpClients
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from '@jest/globals';

/** Keep in sync with HTTP_CLIENTS in eslint.config.js (http/https are built in, so not in package.json). */
const HTTP_CLIENTS = ['axios', 'node-fetch', 'undici', 'got'];
const BUILT_IN_HTTP = ['http', 'https', 'node:http', 'node:https'];

const SRC_DIR = 'src';
const GENERATED_DIR = join(SRC_DIR, 'generated');

const packageJson = JSON.parse(readFileSync('package.json', 'utf8')) as {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

/** All .ts files in src, without the generated Prisma client. */
function sourceFiles(dir: string = SRC_DIR): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return path === GENERATED_DIR ? [] : sourceFiles(path);
    return path.endsWith('.ts') ? [path] : [];
  });
}

/** The module names a file imports, with `import ... from 'x'`, `import 'x'` or `import('x')`. */
function importsOf(file: string): string[] {
  const code = readFileSync(file, 'utf8');
  return [...code.matchAll(/(?:from\s+|import\s*\(?\s*)['"]([^'"]+)['"]/g)].map((match) => match[1] as string);
}

describe('package.json', () => {
  it.each(['dependencies', 'devDependencies'] as const)('has no HTTP client in %s', (section) => {
    const installed = Object.keys(packageJson[section] ?? {});

    expect(installed.filter((name) => HTTP_CLIENTS.includes(name))).toEqual([]);
  });
});

describe('src', () => {
  it('imports no HTTP client', () => {
    const blocked = [...HTTP_CLIENTS, ...BUILT_IN_HTTP];
    const httpImports = sourceFiles().flatMap((file) =>
      importsOf(file)
        .filter((name) => blocked.includes(name))
        .map((name) => `${file}: ${name}`),
    );

    expect(httpImports).toEqual([]);
  });

  it('does not call fetch', () => {
    const fetchCalls = sourceFiles().filter((file) => /\bfetch\s*\(/.test(readFileSync(file, 'utf8')));

    expect(fetchCalls).toEqual([]);
  });

  it('finds the imports it checks', () => {
    // Guards the check above: if the import pattern stopped matching, it would always pass
    expect(importsOf(join(SRC_DIR, 'app.ts'))).toContain('express');
  });
});

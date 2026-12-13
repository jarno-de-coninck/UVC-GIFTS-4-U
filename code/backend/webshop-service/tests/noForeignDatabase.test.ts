import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from '@jest/globals';

/**
 * WS-TR003 / WS-TR002: the webshop only reads its own database. The one place that opens it is
 * `src/lib/prisma.ts`, with the service's own `DATABASE_URL`; everything else goes through that client.
 */
const ALLOWED_FILE = join('src', 'lib', 'prisma.ts');

/** Things that open a database connection or point at a database. */
const DATABASE_ACCESS = [/DATABASE_URL/, /new PrismaClient\(/, /better-sqlite3/, /adapter-better-sqlite3/];

/** Drivers of databases that belong to nobody in this service. */
const OTHER_DATABASE_DRIVERS = ['pg', 'mysql', 'mysql2', 'mssql', 'mongodb', 'mongoose', 'sqlite3', 'redis', 'ioredis', '@prisma/adapter-pg'];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : sourceFiles(path);
    return entry.name.endsWith('.ts') ? [path] : [];
  });
}

const packageJson = JSON.parse(readFileSync('package.json', 'utf8')) as {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

describe('database access', () => {
  it('is only set up in src/lib/prisma.ts', () => {
    const offenders = sourceFiles('src').filter(
      (file) => file !== ALLOWED_FILE && DATABASE_ACCESS.some((pattern) => pattern.test(readFileSync(file, 'utf8'))),
    );

    expect(offenders).toEqual([]);
  });

  it('uses the service\'s own DATABASE_URL', () => {
    expect(readFileSync(ALLOWED_FILE, 'utf8')).toContain('process.env.DATABASE_URL');
  });

  it.each(['dependencies', 'devDependencies'] as const)('has no driver for another database in %s', (section) => {
    const installed = Object.keys(packageJson[section] ?? {});

    expect(installed.filter((name) => OTHER_DATABASE_DRIVERS.includes(name))).toEqual([]);
  });
});

/**
 * DHL only uses its own database (US-DHL-16 AC1, AC3).
 *
 * Checks the source code and docker-compose.yml, so a connection to another
 * service's database is caught in CI instead of in a review.
 *
 * @module tests/lib/ownDatabase
 */
import { describe, it, expect } from '@jest/globals';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC_DIR = 'src';
const GENERATED_DIR = join(SRC_DIR, 'generated');

/** All .ts files in src, without the generated Prisma client. */
function sourceFiles(dir: string = SRC_DIR): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return path === GENERATED_DIR ? [] : sourceFiles(path);
    return path.endsWith('.ts') ? [path] : [];
  });
}

/** The lines of one service block in docker-compose.yml, up to the next service. */
function composeService(name: string): string {
  const compose = readFileSync('../docker-compose.yml', 'utf8').replace(/\r\n/g, '\n');
  const start = compose.indexOf(`\n  ${name}:\n`);
  const end = compose.slice(start + 1).search(/\n {2}\S|\n\S/);
  return compose.slice(start, start + 1 + end);
}

describe('DHL uses only its own database', () => {
  it('opens the database in one place only: src/lib/prisma.ts', () => {
    const filesWithConnection = sourceFiles().filter((file) =>
      /new PrismaClient|better-sqlite3|DATABASE_URL/.test(readFileSync(file, 'utf8')),
    );

    expect(filesWithConnection).toEqual([join(SRC_DIR, 'lib', 'prisma.ts')]);
  });

  it('has no connection string to a database in the source code', () => {
    const connectionStrings = sourceFiles().flatMap((file) =>
      (readFileSync(file, 'utf8').match(/(file|postgres(ql)?|mysql|mongodb):\/\/?[^'"`\s]+/g) ?? []).map(
        (match) => `${file}: ${match}`,
      ),
    );

    expect(connectionStrings).toEqual([]);
  });

  it('mounts only the dhl-data volume in docker-compose', () => {
    const dhl = composeService('dhl-service');

    expect(dhl).toContain('DATABASE_URL: file:/data/database.sqlite');
    expect(dhl.match(/- [\w-]+:\/data/g)).toEqual(['- dhl-data:/data']);
  });

  it('does not share the dhl-data volume with another service', () => {
    const compose = readFileSync('../docker-compose.yml', 'utf8');

    expect(compose.match(/- dhl-data:/g)).toHaveLength(1);
  });
});

import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';

export function createTestDatabase(name: string): void {
  process.env.DATABASE_URL = `file:./data/${name}.sqlite`;
  rmSync(`data/${name}.sqlite`, { force: true });
  execSync('npx prisma migrate deploy', { stdio: 'ignore', env: { ...process.env } });
}

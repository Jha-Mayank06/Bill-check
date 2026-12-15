import { execSync } from 'node:child_process';

export default function globalSetup() {
  const url =
    process.env.TEST_DATABASE_URL || 'postgresql://bill:bill@localhost:5432/billcheck_test';
  execSync('npx prisma migrate reset --force --skip-seed --skip-generate', {
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  });
}

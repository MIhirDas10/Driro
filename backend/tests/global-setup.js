import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startPostgres, stopPostgres } from '../scripts/postgres.js';

const PORT = 5545;

// Tests get their own throwaway server, so they never touch development data.
export default async function setup() {
  const databaseDir = mkdtempSync(join(tmpdir(), 'clinic-test-'));
  const cleanUp = () => {
    stopPostgres(databaseDir);
    rmSync(databaseDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
  try {
    await startPostgres({ databaseDir, port: PORT });
    process.env.DATABASE_URL = `postgresql://postgres:postgres@localhost:${PORT}/clinic_test`;
    execSync('npx prisma migrate deploy', { env: process.env, stdio: 'pipe' }); // also creates the database
  } catch (error) {
    cleanUp();
    throw error;
  }
  return cleanUp;
}

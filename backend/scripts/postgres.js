import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';

// A real PostgreSQL server from npm, so nobody has to install one.
// For local development and tests only.

const platform = process.platform === 'win32' ? 'windows' : process.platform;
const require = createRequire(import.meta.url);
const binaries = await import(
  pathToFileURL(require.resolve(`@embedded-postgres/${platform}-${process.arch}`)).href
);

// pg_ctl is used instead of starting postgres directly because PostgreSQL will
// not run as a Windows administrator, and pg_ctl drops those rights first.
const pgCtl = (databaseDir, ...args) =>
  execFileSync(binaries.pg_ctl, ['-D', databaseDir, '-w', ...args], { stdio: 'ignore' });

export function isRunning(databaseDir) {
  try {
    pgCtl(databaseDir, 'status');
    return true;
  } catch {
    return false;
  }
}

export async function startPostgres({ databaseDir, port }) {
  if (!existsSync(join(databaseDir, 'PG_VERSION'))) {
    await new EmbeddedPostgres({
      databaseDir,
      user: 'postgres',
      password: 'postgres',
      initdbFlags: ['--encoding=UTF8', '--locale=C'],
      onLog: () => {},
    }).initialise();
  }
  if (isRunning(databaseDir)) return;

  const log = join(databaseDir, 'server.log');
  try {
    pgCtl(databaseDir, '-l', log, '-o', `-p ${port} -c listen_addresses=localhost`, 'start');
  } catch {
    throw new Error(`PostgreSQL did not start. See ${log}`);
  }
}

export function stopPostgres(databaseDir) {
  if (isRunning(databaseDir)) pgCtl(databaseDir, '-m', 'fast', 'stop');
}

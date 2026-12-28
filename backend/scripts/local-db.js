import { fileURLToPath } from 'node:url';
import { startPostgres, stopPostgres } from './postgres.js';

const PORT = 5544; // matches DATABASE_URL in .env.example
const databaseDir = fileURLToPath(new URL('../.postgres', import.meta.url));

try {
  if (process.argv[2] === 'stop') {
    stopPostgres(databaseDir);
    console.log('PostgreSQL stopped. Your data is kept.');
  } else {
    await startPostgres({ databaseDir, port: PORT });
    console.log(`PostgreSQL is running on port ${PORT}. Stop it with: npm run db:stop`);
  }
  process.exit(0);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

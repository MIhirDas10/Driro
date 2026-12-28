import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1),
  // The website allowed to change data through this API.
  FRONTEND_URL: z
    .url()
    .default('http://localhost:5173')
    .transform((url) => new URL(url).origin),
  // How many proxies sit in front of the server. Needed to see the real visitor IP.
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // Names only: never print the values, they may be secrets.
  const names = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
  throw new Error(`Missing or invalid environment variables: ${names}`);
}

export const config = { ...parsed.data, isProduction: parsed.data.NODE_ENV === 'production' };

import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient({
  // During a rush, wait for a free connection instead of failing after 2 seconds.
  transactionOptions: { maxWait: 10_000, timeout: 15_000 },
});

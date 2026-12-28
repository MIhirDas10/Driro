import { Router } from 'express';
import { prisma } from '../../lib/db.js';

export const healthRoutes = Router();

healthRoutes.get('/', async (req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  res.json({ status: 'ok' });
});

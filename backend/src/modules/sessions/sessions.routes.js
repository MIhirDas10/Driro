import { Router } from 'express';
import { z } from 'zod';
import { idParams } from '../../lib/schemas.js';
import { validate } from '../../middleware/validate.js';
import { getSessionWithSlots, listBranches, listSessions } from './sessions.service.js';

const listQuery = z.object({
  branchId: z.uuid().optional(),
  doctorId: z.uuid().optional(),
  speciality: z.string().trim().min(1).max(100).optional(),
  date: z.iso.date().optional(),
});

// Public on purpose: people can check a doctor is available before travelling.
export const sessionRoutes = Router();

sessionRoutes.get('/branches', async (req, res) => {
  res.json({ branches: await listBranches() });
});

sessionRoutes.get('/sessions', validate('query', listQuery), async (req, res) => {
  res.json({ sessions: await listSessions(req.valid.query) });
});

sessionRoutes.get('/sessions/:id', validate('params', idParams), async (req, res) => {
  res.json({ session: await getSessionWithSlots(req.valid.params.id) });
});

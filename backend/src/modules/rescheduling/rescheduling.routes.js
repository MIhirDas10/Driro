import { Router } from 'express';
import { z } from 'zod';
import { idParams } from '../../lib/schemas.js';
import { requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { closeFollowUp, listFollowUps } from './rescheduling.service.js';

const closeBody = z.object({ note: z.string().trim().min(3).max(300) });

export const followUpRoutes = Router();

followUpRoutes.get('/', requireRole('RECEPTIONIST', 'ADMIN'), async (req, res) => {
  res.json({ followUps: await listFollowUps(req.user) });
});

followUpRoutes.post(
  '/:id/close',
  requireRole('RECEPTIONIST'),
  validate('params', idParams),
  validate('body', closeBody),
  async (req, res) => {
    await closeFollowUp(req.user, req.valid.params.id, req.valid.body.note);
    res.status(204).end();
  },
);

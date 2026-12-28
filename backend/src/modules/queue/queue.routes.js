import { Router } from 'express';
import { z } from 'zod';
import { idParams } from '../../lib/schemas.js';
import { requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { streamQueueChanges } from './queue.events.js';
import {
  assertCanFollow,
  callNext,
  finishSession,
  getQueue,
  listDaySessions,
} from './queue.service.js';

const dayQuery = z.object({ date: z.iso.date().optional() });
const callNextBody = z.object({
  currentAppointmentId: z.uuid().nullable(), // null when nobody is in the room
  outcome: z.enum(['COMPLETED', 'NO_SHOW']).default('COMPLETED'),
});

export const queueRoutes = Router();

queueRoutes.get(
  '/',
  requireRole('RECEPTIONIST', 'DOCTOR', 'ADMIN'),
  validate('query', dayQuery),
  async (req, res) => {
    res.json({ sessions: await listDaySessions(req.user, req.valid.query.date) });
  },
);

queueRoutes.get('/:id', validate('params', idParams), async (req, res) => {
  res.json({ queue: await getQueue(req.user, req.valid.params.id) });
});

queueRoutes.get('/:id/events', validate('params', idParams), async (req, res) => {
  await assertCanFollow(req.user, req.valid.params.id);
  streamQueueChanges(req, res, req.valid.params.id);
});

queueRoutes.post(
  '/:id/call-next',
  requireRole('DOCTOR'),
  validate('params', idParams),
  validate('body', callNextBody),
  async (req, res) => {
    res.json(await callNext(req.user, req.valid.params.id, req.valid.body));
  },
);

queueRoutes.post(
  '/:id/finish',
  requireRole('DOCTOR'),
  validate('params', idParams),
  async (req, res) => {
    res.json({ queue: await finishSession(req.user, req.valid.params.id) });
  },
);

import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { listNotifications, markRead } from './notifications.service.js';

const readBody = z.object({ ids: z.array(z.uuid()).min(1).max(50) });

export const notificationRoutes = Router();

notificationRoutes.get('/', async (req, res) => {
  res.json(await listNotifications(req.user));
});

notificationRoutes.post('/read', validate('body', readBody), async (req, res) => {
  await markRead(req.user, req.valid.body.ids);
  res.status(204).end();
});

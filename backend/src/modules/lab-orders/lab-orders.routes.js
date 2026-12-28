import { Router } from 'express';
import { z } from 'zod';
import { idParams } from '../../lib/schemas.js';
import { requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { getLabOrder, listLabOrders, orderTest, takeStep } from './lab-orders.service.js';

const orderBody = z.object({
  appointmentId: z.uuid(),
  testName: z
    .string()
    .transform((name) => name.trim().replace(/\s+/g, ' '))
    .pipe(z.string().min(2).max(100)),
});
const stepBody = z.object({ version: z.number().int().min(1) });
const submitBody = stepBody.extend({ result: z.string().trim().min(1).max(5000) });
const returnBody = stepBody.extend({ reason: z.string().trim().min(3).max(300) });

export const labOrderRoutes = Router();

labOrderRoutes.get('/', async (req, res) => {
  res.json({ labOrders: await listLabOrders(req.user) });
});

labOrderRoutes.get('/:id', validate('params', idParams), async (req, res) => {
  res.json({ labOrder: await getLabOrder(req.user, req.valid.params.id) });
});

labOrderRoutes.post('/', requireRole('DOCTOR'), validate('body', orderBody), async (req, res) => {
  const { labOrder, created } = await orderTest(req.user, req.valid.body);
  res.status(created ? 201 : 200).json({ labOrder });
});

const addStep = (name, role, body) =>
  labOrderRoutes.post(
    `/:id/${name}`,
    requireRole(role),
    validate('params', idParams),
    validate('body', body),
    async (req, res) => {
      const labOrder = await takeStep(req.user, req.valid.params.id, name, req.valid.body);
      res.json({ labOrder });
    },
  );

addStep('collect', 'LAB_TECHNICIAN', stepBody);
addStep('start', 'LAB_TECHNICIAN', stepBody);
addStep('submit', 'LAB_TECHNICIAN', submitBody);
addStep('return', 'DOCTOR', returnBody);
addStep('release', 'DOCTOR', stepBody);

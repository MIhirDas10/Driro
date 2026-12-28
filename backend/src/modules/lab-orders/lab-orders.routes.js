import { Router } from 'express';
import { idParams } from '../../lib/schemas.js';
import { validate } from '../../middleware/validate.js';
import { getLabOrder, listLabOrders } from './lab-orders.service.js';

export const labOrderRoutes = Router();

labOrderRoutes.get('/', async (req, res) => {
  res.json({ labOrders: await listLabOrders(req.user) });
});

labOrderRoutes.get('/:id', validate('params', idParams), async (req, res) => {
  res.json({ labOrder: await getLabOrder(req.user, req.valid.params.id) });
});

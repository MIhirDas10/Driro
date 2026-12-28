import { Router } from 'express';
import { z } from 'zod';
import { idParams, patientDetails } from '../../lib/schemas.js';
import { requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { getPatient, registerWalkIn, searchPatients } from './patients.service.js';

const searchQuery = z.object({ search: z.string().trim().max(100).optional() });

export const patientRoutes = Router();

patientRoutes.get(
  '/',
  requireRole('RECEPTIONIST', 'DOCTOR', 'ADMIN'),
  validate('query', searchQuery),
  async (req, res) => {
    res.json({ patients: await searchPatients(req.user, req.valid.query.search) });
  },
);

patientRoutes.post(
  '/',
  requireRole('RECEPTIONIST'),
  validate('body', patientDetails),
  async (req, res) => {
    res.status(201).json({ patient: await registerWalkIn(req.user, req.valid.body) });
  },
);

patientRoutes.get('/:id', validate('params', idParams), async (req, res) => {
  res.json({ patient: await getPatient(req.user, req.valid.params.id) });
});

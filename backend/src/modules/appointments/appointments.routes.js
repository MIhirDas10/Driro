import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { idParams } from '../../lib/schemas.js';
import { requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { checkIn } from '../queue/queue.service.js';
import { suggestTimes } from '../rescheduling/rescheduling.service.js';
import { bookAppointment, cancelAppointment, listAppointments } from './appointments.service.js';

const bookBody = z.object({
  sessionId: z.uuid(),
  slotNumber: z.number().int().min(1).max(1000),
  patientId: z.uuid().optional(), // sent by reception only
  rescheduledFromId: z.uuid().optional(), // the appointment the clinic had to cancel
});
const cancelBody = z.object({ reason: z.string().trim().min(3).max(300).optional() });
const listQuery = z.object({ sessionId: z.uuid().optional() });

export const appointmentRoutes = Router();

appointmentRoutes.get('/', validate('query', listQuery), async (req, res) => {
  res.json({ appointments: await listAppointments(req.user, req.valid.query) });
});

appointmentRoutes.post(
  '/',
  requireRole('PATIENT', 'RECEPTIONIST'),
  validate('body', bookBody),
  async (req, res) => {
    const { appointment, created } = await bookAppointment(req.user, req.valid.body);
    res.status(created ? 201 : 200).json({ appointment });
  },
);

appointmentRoutes.get(
  '/:id/new-times',
  requireRole('PATIENT', 'RECEPTIONIST'),
  validate('params', idParams),
  async (req, res) => {
    res.json({ offers: await suggestTimes(req.user, req.valid.params.id) });
  },
);

appointmentRoutes.post(
  '/:id/cancel',
  requireRole('PATIENT', 'RECEPTIONIST'),
  validate('params', idParams),
  validate('body', cancelBody),
  async (req, res) => {
    const { reason } = req.valid.body;
    if (req.user.role === 'RECEPTIONIST' && !reason) {
      throw new AppError(400, 'INVALID_INPUT', 'Please check the highlighted fields.', {
        reason: 'Give the patient a reason.',
      });
    }
    res.json({ appointment: await cancelAppointment(req.user, req.valid.params.id, reason) });
  },
);

appointmentRoutes.post(
  '/:id/check-in',
  requireRole('RECEPTIONIST'),
  validate('params', idParams),
  async (req, res) => {
    res.json({ queue: await checkIn(req.user, req.valid.params.id) });
  },
);

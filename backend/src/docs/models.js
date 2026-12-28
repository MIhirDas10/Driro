// The shape of every answer. Tests compare these with what the API really sends.
import { z } from 'zod';

const id = z.uuid();
const time = z.iso.datetime();
const model = z.strictObject;
const text = z.string();
const count = z.number().int().min(0);

const ROLES = ['PATIENT', 'RECEPTIONIST', 'DOCTOR', 'LAB_TECHNICIAN', 'ADMIN'];
const SESSION_STATUSES = ['OPEN', 'RUNNING', 'FINISHED', 'CANCELLED'];
const APPOINTMENT_STATUSES = [
  'BOOKED',
  'CHECKED_IN',
  'IN_CONSULTATION',
  'COMPLETED',
  'NO_SHOW',
  'CANCELLED',
];
const LAB_STATUSES = ['ORDERED', 'SAMPLE_COLLECTED', 'TESTING', 'AWAITING_APPROVAL', 'RELEASED'];

const branch = model({ id, name: text });
const doctor = model({ id, fullName: text, speciality: text, photoUrl: text.nullable() });
const patientName = model({ id, patientNumber: text, fullName: text });
const patientContact = patientName.extend({ phone: text });

export const user = model({
  id,
  email: text,
  fullName: text,
  role: z.enum(ROLES),
  branch: branch.nullable(),
  patientId: id.nullable(),
  doctorId: id.nullable(),
  photoUrl: text.nullable(),
});

export const branchDetails = branch.extend({ address: text, phone: text });

export const session = model({
  id,
  status: z.enum(SESSION_STATUSES),
  startsAt: time,
  endsAt: time,
  slotMinutes: count,
  branch: branch.extend({ address: text }),
  doctor: doctor.extend({ qualifications: text }),
  totalSlots: count,
  freeSlotCount: count,
  nextFreeAt: time.nullable(),
});
export const sessionWithSlots = session.extend({
  freeSlots: z.array(model({ slotNumber: count, startsAt: time, endsAt: time })),
});
export const cancelledSession = model({
  id,
  status: z.literal('CANCELLED'),
  affectedCount: count,
  notifiedCount: count,
  toCallCount: count,
});

export const patient = patientContact.extend({
  dateOfBirth: z.iso.date(),
  gender: z.enum(['FEMALE', 'MALE', 'OTHER']),
  hasLogin: z.boolean(),
});

export const appointment = model({
  id,
  status: z.enum(APPOINTMENT_STATUSES),
  needsNewTime: z.boolean(),
  cancelReason: text.nullable(),
  serial: count,
  startsAt: time,
  endsAt: time,
  version: count,
  patient: patientName,
  sessionId: id,
  branch,
  doctor,
});
export const offer = model({
  sessionId: id,
  serial: count,
  startsAt: time,
  doctor,
  branch,
  isSameDoctor: z.boolean(),
  isSameBranch: z.boolean(),
});
export const followUp = model({
  appointmentId: id,
  serial: count,
  startsAt: time,
  reason: text,
  doctor,
  branch,
  patient: patientContact,
  hasAccount: z.boolean(),
});

const queueSession = model({
  id,
  status: z.enum(SESSION_STATUSES),
  cancelReason: text.nullable(),
  startsAt: time,
  endsAt: time,
  branch,
  doctor,
});
export const daySession = queueSession.extend({
  bookedCount: count,
  waitingCount: count,
  completedCount: count,
});

const queue = model({
  session: queueSession,
  nowServing: count.nullable(),
  waitingCount: count,
});
export const patientQueue = queue.extend({
  mine: model({
    appointmentId: id,
    serial: count,
    status: z.enum(APPOINTMENT_STATUSES),
    patientsAhead: count.nullable(),
    estimatedCallAt: time.nullable(),
  }),
});
export const staffQueue = queue.extend({
  currentAppointmentId: id.nullable(),
  patients: z.array(
    model({
      appointmentId: id,
      serial: count,
      status: z.enum(APPOINTMENT_STATUSES),
      slotStartsAt: time,
      checkedInAt: time.nullable(),
      calledAt: time.nullable(),
      needsNewTime: z.boolean(),
      patient: patientContact,
    }),
  ),
});

export const labOrder = model({
  id,
  testName: text,
  status: z.enum(LAB_STATUSES),
  statusSince: time,
  patient: patientName,
  branch,
  orderedBy: text,
  approvedBy: text.nullable(),
  createdAt: time,
  releasedAt: time.nullable(),
  version: count,
  result: text.nullable(),
  resultEnteredBy: text.nullable(),
  returnReason: text.nullable(),
});

export const notification = model({
  id,
  type: z.enum([
    'APPOINTMENT_BOOKED',
    'APPOINTMENT_CANCELLED',
    'SESSION_CANCELLED',
    'REPORT_RELEASED',
  ]),
  title: text,
  body: text,
  readAt: time.nullable(),
  createdAt: time,
});
